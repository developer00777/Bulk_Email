import os
import re
import uuid
import asyncio
import dns.resolver
from datetime import datetime
from typing import Optional
from contextlib import asynccontextmanager

import httpx
import pandas as pd
from fastapi import FastAPI, UploadFile, File, Form, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv

load_dotenv()


def validate_email_format(email: str) -> bool:
    """Check if email has valid format."""
    pattern = r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'
    return bool(re.match(pattern, email))


def check_mx_record(domain: str) -> bool:
    """Check if domain has MX records (can receive email)."""
    try:
        dns.resolver.resolve(domain, 'MX')
        return True
    except (dns.resolver.NXDOMAIN, dns.resolver.NoAnswer, dns.resolver.NoNameservers, Exception):
        return False


def validate_email(email: str) -> dict:
    """
    Validate email address format and deliverability.
    Returns dict with 'valid' status and 'reason' if invalid.
    """
    # Check format
    if not validate_email_format(email):
        return {"valid": False, "reason": "Invalid email format"}

    # Extract domain
    try:
        domain = email.split('@')[1]
    except IndexError:
        return {"valid": False, "reason": "Invalid email format - missing domain"}

    # Check MX record
    if not check_mx_record(domain):
        return {"valid": False, "reason": f"Domain '{domain}' cannot receive emails (no MX record)"}

    return {"valid": True, "reason": None}

# In-memory storage for campaigns (in production, use a database)
campaigns = {}
websocket_connections: dict[str, list[WebSocket]] = {}


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield


app = FastAPI(title="Bulk Email Orchestrator", lifespan=lifespan)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configuration - n8n webhook URL
PRODUCTION_WEBHOOK_URL = os.getenv("PRODUCTION_WEBHOOK_URL", "https://championtest.up.railway.app/webhook/email_agent")
RATE_LIMIT_DELAY = int(os.getenv("RATE_LIMIT_DELAY", "3"))


class CampaignStatus(BaseModel):
    campaignId: str
    status: str
    total: int
    processed: int
    successful: int
    failed: int
    undeliverable: int = 0
    currentRecipient: Optional[str] = None
    percentComplete: float
    results: dict


async def broadcast_progress(campaign_id: str, data: dict):
    """Broadcast progress to all connected WebSocket clients for a campaign."""
    if campaign_id in websocket_connections:
        disconnected = []
        for ws in websocket_connections[campaign_id]:
            try:
                await ws.send_json({"type": "progress", "data": data})
            except Exception:
                disconnected.append(ws)
        for ws in disconnected:
            websocket_connections[campaign_id].remove(ws)


async def call_webhook(
    campaign_id: str,
    from_email: str,
    from_name: str,
    subject: str,
    body: str,
    tone: str,
    recipient: dict
) -> dict:
    """
    Call the n8n email_agent webhook.

    n8n expects:
    - to: recipient email
    - subject: email subject
    - body: email body/key points (the intent/instructions for AI)
    - tone: email tone (professional, friendly, etc.)
    - fromEmail: sender's email
    - fromName: sender's name
    """
    timeout = 120.0  # 2 minutes timeout

    # Replace placeholders in subject and body
    recipient_name = recipient.get("name", "")
    first_name = recipient_name.split()[0] if recipient_name else ""
    company = recipient.get("company", "")

    personalized_subject = subject.replace("{{name}}", recipient_name).replace("{{firstName}}", first_name).replace("{{company}}", company)
    personalized_body = body.replace("{{name}}", recipient_name).replace("{{firstName}}", first_name).replace("{{company}}", company)

    # Payload matching n8n webhook expectations (simple format)
    payload = {
        "to": recipient["email"],
        "subject": personalized_subject,
        "body": personalized_body,
        "tone": tone,
        "fromEmail": from_email,
        "fromName": from_name
    }

    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.post(
                PRODUCTION_WEBHOOK_URL,
                json=payload,
                headers={"Content-Type": "application/json"}
            )

            response.raise_for_status()

            # Handle empty response body (HTTP 200 with no content means success)
            response_text = response.text.strip()
            if not response_text:
                # Empty response but HTTP 200 - treat as success
                return {
                    "success": True,
                    "messageId": str(uuid.uuid4()),
                    "sentAt": datetime.utcnow().isoformat(),
                    "recipient": recipient["email"],
                    "response": {"status": "sent"}
                }

            try:
                result = response.json()
            except Exception:
                # Non-JSON response but HTTP 200 - treat as success
                return {
                    "success": True,
                    "messageId": str(uuid.uuid4()),
                    "sentAt": datetime.utcnow().isoformat(),
                    "recipient": recipient["email"],
                    "response": {"raw": response_text}
                }

            # n8n returns the formatted response - check if email was sent
            # The workflow returns status: 'draft' but actually sends via SMTP tool
            if result.get("status") == "draft" or result.get("emailBody") or result.get("response") or result.get("success"):
                return {
                    "success": True,
                    "messageId": str(uuid.uuid4()),
                    "sentAt": datetime.utcnow().isoformat(),
                    "recipient": recipient["email"],
                    "response": result
                }
            else:
                return {
                    "success": False,
                    "error": result.get("error", "Unknown response from webhook"),
                    "recipient": recipient["email"]
                }

    except httpx.TimeoutException:
        return {
            "success": False,
            "error": "Webhook timeout - no response within 2 minutes",
            "recipient": recipient["email"]
        }
    except httpx.HTTPStatusError as e:
        return {
            "success": False,
            "error": f"HTTP error: {e.response.status_code}",
            "recipient": recipient["email"]
        }
    except Exception as e:
        return {
            "success": False,
            "error": f"Unexpected error: {str(e)}",
            "recipient": recipient["email"]
        }


async def process_campaign(
    campaign_id: str,
    from_email: str,
    from_name: str,
    subject: str,
    body: str,
    tone: str,
    recipients: list[dict]
):
    """
    Main orchestration function that loops through recipients one by one.
    Validates emails first, then sends to valid ones and tracks undeliverable.
    """
    campaign = campaigns[campaign_id]
    campaign["status"] = "in_progress"
    campaign["startedAt"] = datetime.utcnow().isoformat()

    for index, recipient in enumerate(recipients):
        # Update current recipient
        campaign["currentRecipient"] = recipient["email"]
        await broadcast_progress(campaign_id, {
            "processed": campaign["processed"],
            "successful": campaign["successful"],
            "failed": campaign["failed"],
            "undeliverable": campaign["undeliverable"],
            "currentRecipient": recipient["email"],
            "percentComplete": campaign["percentComplete"],
            "status": "validating"
        })

        # Validate email before sending
        validation = validate_email(recipient["email"])

        if not validation["valid"]:
            # Email is undeliverable - skip sending
            campaign["undeliverable"] += 1
            campaign["results"]["undeliverable"].append({
                "email": recipient["email"],
                "name": recipient.get("name", ""),
                "reason": validation["reason"],
                "checkedAt": datetime.utcnow().isoformat()
            })

            # Update progress
            campaign["processed"] += 1
            campaign["percentComplete"] = (campaign["processed"] / campaign["total"]) * 100

            # Broadcast progress
            await broadcast_progress(campaign_id, {
                "processed": campaign["processed"],
                "successful": campaign["successful"],
                "failed": campaign["failed"],
                "undeliverable": campaign["undeliverable"],
                "currentRecipient": recipient["email"],
                "percentComplete": campaign["percentComplete"],
                "status": "processing",
                "lastResult": "undeliverable"
            })

            # Small delay before next
            if index < len(recipients) - 1:
                await asyncio.sleep(0.5)
            continue

        # Update status to sending
        await broadcast_progress(campaign_id, {
            "processed": campaign["processed"],
            "successful": campaign["successful"],
            "failed": campaign["failed"],
            "undeliverable": campaign["undeliverable"],
            "currentRecipient": recipient["email"],
            "percentComplete": campaign["percentComplete"],
            "status": "sending"
        })

        # Call webhook and wait for response
        result = await call_webhook(
            campaign_id=campaign_id,
            from_email=from_email,
            from_name=from_name,
            subject=subject,
            body=body,
            tone=tone,
            recipient=recipient
        )

        if result["success"]:
            campaign["successful"] += 1
            campaign["results"]["successful"].append({
                "email": recipient["email"],
                "name": recipient.get("name", ""),
                "messageId": result.get("messageId"),
                "sentAt": result.get("sentAt")
            })
        else:
            campaign["failed"] += 1
            campaign["results"]["failed"].append({
                "email": recipient["email"],
                "name": recipient.get("name", ""),
                "reason": result.get("error", "Unknown error")
            })

        # Update progress
        campaign["processed"] += 1
        campaign["percentComplete"] = (campaign["processed"] / campaign["total"]) * 100

        # Broadcast progress
        await broadcast_progress(campaign_id, {
            "processed": campaign["processed"],
            "successful": campaign["successful"],
            "failed": campaign["failed"],
            "undeliverable": campaign["undeliverable"],
            "currentRecipient": recipient["email"],
            "percentComplete": campaign["percentComplete"],
            "status": "processing",
            "lastResult": "success" if result["success"] else "failed"
        })

        # Rate limiting - wait before sending next email (only if not last email)
        if index < len(recipients) - 1:
            await asyncio.sleep(RATE_LIMIT_DELAY)

    # Campaign complete
    campaign["status"] = "completed"
    campaign["completedAt"] = datetime.utcnow().isoformat()
    campaign["currentRecipient"] = None

    # Final broadcast
    await broadcast_progress(campaign_id, {
        "processed": campaign["processed"],
        "successful": campaign["successful"],
        "failed": campaign["failed"],
        "undeliverable": campaign["undeliverable"],
        "percentComplete": 100,
        "status": "completed"
    })


@app.get("/")
async def root():
    return {"message": "Bulk Email Orchestrator API", "status": "running"}


@app.get("/health")
async def health():
    return {"status": "healthy"}


@app.post("/api/campaigns/send")
async def start_campaign(
    fromEmail: str = Form(...),
    fromName: str = Form(...),
    subject: str = Form(...),
    body: str = Form(...),
    tone: str = Form(default="professional"),
    file: UploadFile = File(...)
):
    """
    Start a new email campaign.

    Form fields:
    - fromEmail: Sender's email address
    - fromName: Sender's display name
    - subject: Email subject (supports {{name}}, {{firstName}}, {{company}} placeholders)
    - body: Email body/key points (supports placeholders)
    - tone: Email tone (professional, friendly, formal, casual, urgent, persuasive)
    - file: Excel file with recipients (must have 'email' column, optional 'name', 'company')
    """
    # Validate file type
    if not file.filename.endswith(('.xlsx', '.xls', '.csv')):
        raise HTTPException(status_code=400, detail="Invalid file type. Please upload .xlsx, .xls, or .csv")

    # Read the file
    try:
        content = await file.read()
        if file.filename.endswith('.csv'):
            import io
            df = pd.read_csv(io.BytesIO(content))
        else:
            import io
            df = pd.read_excel(io.BytesIO(content))
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Error reading file: {str(e)}")

    # Normalize column names
    df.columns = df.columns.str.lower().str.strip()

    if 'email' not in df.columns:
        raise HTTPException(status_code=400, detail="Excel file must contain 'email' column")

    # Clean and prepare recipients
    recipients = []
    for _, row in df.iterrows():
        email = str(row.get('email', '')).strip()
        if email and '@' in email and email != 'nan':
            recipients.append({
                "email": email,
                "name": str(row.get('name', '')).strip() if 'name' in df.columns and str(row.get('name', '')) != 'nan' else "",
                "company": str(row.get('company', '')).strip() if 'company' in df.columns and str(row.get('company', '')) != 'nan' else ""
            })

    if not recipients:
        raise HTTPException(status_code=400, detail="No valid email addresses found in file")

    # Generate campaign ID
    campaign_id = f"camp_{uuid.uuid4().hex[:12]}"

    # Initialize campaign
    campaigns[campaign_id] = {
        "id": campaign_id,
        "fromEmail": fromEmail,
        "fromName": fromName,
        "subject": subject,
        "body": body,
        "tone": tone,
        "total": len(recipients),
        "processed": 0,
        "successful": 0,
        "failed": 0,
        "undeliverable": 0,
        "status": "pending",
        "percentComplete": 0,
        "currentRecipient": None,
        "results": {"successful": [], "failed": [], "undeliverable": []},
        "createdAt": datetime.utcnow().isoformat()
    }

    # Start processing in background
    asyncio.create_task(process_campaign(
        campaign_id=campaign_id,
        from_email=fromEmail,
        from_name=fromName,
        subject=subject,
        body=body,
        tone=tone,
        recipients=recipients
    ))

    return {
        "campaignId": campaign_id,
        "status": "processing",
        "totalRecipients": len(recipients),
        "message": "Campaign started successfully"
    }


@app.get("/api/campaigns/{campaign_id}/status")
async def get_campaign_status(campaign_id: str):
    """Get the current status of a campaign."""
    if campaign_id not in campaigns:
        raise HTTPException(status_code=404, detail="Campaign not found")

    campaign = campaigns[campaign_id]
    return CampaignStatus(
        campaignId=campaign["id"],
        status=campaign["status"],
        total=campaign["total"],
        processed=campaign["processed"],
        successful=campaign["successful"],
        failed=campaign["failed"],
        undeliverable=campaign.get("undeliverable", 0),
        currentRecipient=campaign["currentRecipient"],
        percentComplete=campaign["percentComplete"],
        results=campaign["results"]
    )


@app.get("/api/campaigns/{campaign_id}/results")
async def get_campaign_results(campaign_id: str):
    """Get the full results of a completed campaign."""
    if campaign_id not in campaigns:
        raise HTTPException(status_code=404, detail="Campaign not found")

    campaign = campaigns[campaign_id]

    return {
        "campaignId": campaign["id"],
        "status": campaign["status"],
        "summary": {
            "totalProcessed": campaign["processed"],
            "successful": campaign["successful"],
            "failed": campaign["failed"],
            "undeliverable": campaign.get("undeliverable", 0),
            "successRate": (campaign["successful"] / campaign["total"] * 100) if campaign["total"] > 0 else 0,
            "startedAt": campaign.get("startedAt"),
            "completedAt": campaign.get("completedAt")
        },
        "results": campaign["results"]
    }


@app.websocket("/ws/campaigns/{campaign_id}")
async def websocket_endpoint(websocket: WebSocket, campaign_id: str):
    """WebSocket endpoint for real-time campaign progress updates."""
    await websocket.accept()

    # Register connection
    if campaign_id not in websocket_connections:
        websocket_connections[campaign_id] = []
    websocket_connections[campaign_id].append(websocket)

    try:
        # Send initial status if campaign exists
        if campaign_id in campaigns:
            campaign = campaigns[campaign_id]
            await websocket.send_json({
                "type": "initial",
                "data": {
                    "processed": campaign["processed"],
                    "successful": campaign["successful"],
                    "failed": campaign["failed"],
                    "currentRecipient": campaign["currentRecipient"],
                    "percentComplete": campaign["percentComplete"],
                    "status": campaign["status"]
                }
            })

        # Keep connection alive
        while True:
            try:
                await websocket.receive_text()
            except WebSocketDisconnect:
                break
    finally:
        # Cleanup
        if campaign_id in websocket_connections:
            if websocket in websocket_connections[campaign_id]:
                websocket_connections[campaign_id].remove(websocket)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
