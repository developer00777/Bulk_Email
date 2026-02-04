# Product Requirements Document (PRD)
## AI-Powered Bulk Email System with Python Orchestration

---

## 1. Executive Summary

### 1.1 Product Overview
A streamlined bulk email system that uses a Python Docker container to orchestrate email sending by calling an AI-powered email writer webhook. The system features a React frontend for user input and handles looping, state management, and progress tracking server-side.

### 1.2 Core Value Proposition
- **Simple Architecture**: Python handles all looping logic, eliminating complex n8n workflows
- **AI-Powered Content**: Each email is personalized by an AI webhook
- **User-Friendly**: React frontend with Excel upload for bulk operations
- **Reliable**: Sequential processing with proper error handling and retry logic

### 1.3 Target Users
- Sales teams conducting outreach campaigns
- Marketing professionals running email campaigns
- Startup founders doing investor outreach
- Business development teams for partnership proposals

---

## 2. System Architecture

### 2.1 High-Level Architecture

```
┌─────────────────┐
│  React Frontend │
│  (Web UI)       │
└────────┬────────┘
         │ HTTP POST
         ▼
┌─────────────────┐
│  Python FastAPI │
│  Docker Service │
│  (Orchestrator) │
└────────┬────────┘
         │ Sequential Webhook Calls
         ▼
┌─────────────────┐
│  n8n Webhook    │
│  AI Email       │
│  Writer + Send  │
└─────────────────┘
         │
         ▼
┌─────────────────┐
│  SMTP Service   │
│  + PostgreSQL   │
└─────────────────┘
```

### 2.2 Component Breakdown

**Frontend (React)**
- User input form
- Excel file upload
- Progress tracking UI
- Results dashboard

**Backend (Python Docker)**
- FastAPI web server
- Loop orchestration engine
- Webhook caller
- State management
- Database logger

**AI Webhook (n8n)**
- Email personalization with Claude
- SMTP sending
- PostgreSQL logging
- Success/failure response

**Database (PostgreSQL)**
- Email logs
- Campaign tracking
- User data

---

## 3. Detailed Requirements

### 3.1 Frontend Requirements (React)

#### 3.1.1 User Input Form

**Required Fields:**
```
┌─────────────────────────────────────┐
│  Sender Email: [________________]   │
│  Sender Name:  [________________]   │
│  Subject:      [________________]   │
│  Email Body:   [________________]   │
│                [________________]   │
│                [________________]   │
│  Upload Excel: [Choose File] 📁     │
│                                     │
│  [Send Emails] 🚀                   │
└─────────────────────────────────────┘
```

**Field Specifications:**

| Field | Type | Required | Validation | Placeholder Support |
|-------|------|----------|------------|-------------------|
| Sender Email | Email input | Yes | Valid email format | No |
| Sender Name | Text input | Yes | Max 100 chars | No |
| Subject | Text input | Yes | Max 200 chars | Yes ({{firstName}}, {{company}}) |
| Email Body | Textarea | Yes | Max 5000 chars | Yes ({{name}}, {{firstName}}, {{company}}) |
| Excel File | File upload | Yes | .xlsx, .xls, .csv | N/A |

**Placeholder Support:**
- `{{name}}` - Recipient's full name
- `{{firstName}}` - Recipient's first name only
- `{{company}}` - Recipient's company name

#### 3.1.2 Excel File Requirements

**Required Columns:**
```
| email               | name          | company           |
|---------------------|---------------|-------------------|
| john@startup.com    | John Doe      | Startup Inc       |
| jane@tech.io        | Jane Smith    | Tech Corp         |
| alex@grow.com       | Alex Kumar    | Growth Co         |
```

**Validation:**
- Email column: Required, must contain valid email format
- Name column: Required, must not be empty
- Company column: Optional, defaults to empty string if missing
- Max rows: 1000 per upload
- File size: Max 5MB

#### 3.1.3 Progress Tracking UI

**Real-time Display:**
```
┌─────────────────────────────────────────────────┐
│  Sending Progress                               │
│                                                 │
│  ████████████░░░░░░░░░░░░░░░░ 45%              │
│                                                 │
│  Status: Processing recipient 45 of 100        │
│  Current: john.doe@example.com                 │
│  Successful: 43                                │
│  Failed: 2                                      │
│  Remaining: 55                                 │
│                                                 │
│  Estimated time: 3 minutes 20 seconds          │
└─────────────────────────────────────────────────┘
```

**Real-time Updates:**
- WebSocket connection for live progress
- Updates every email sent
- Shows current recipient being processed
- Running success/failure count

#### 3.1.4 Results Dashboard

**Summary View:**
```
┌─────────────────────────────────────────────────┐
│  Campaign Complete! ✅                           │
│                                                 │
│  Total Processed: 100                          │
│  Successful: 95 (95%)                          │
│  Failed: 5 (5%)                                │
│  Duration: 8 minutes 34 seconds                │
│                                                 │
│  [Download Full Report] 📊                      │
│  [View Failed Emails] ❌                        │
│  [Start New Campaign] 🔄                        │
└─────────────────────────────────────────────────┘
```

**Failed Emails Section:**
```
┌─────────────────────────────────────────────────┐
│  Failed Emails (5)                              │
│                                                 │
│  ❌ john@invalid.com                            │
│     Reason: Invalid email address               │
│                                                 │
│  ❌ jane@bounce.io                              │
│     Reason: SMTP error - Mailbox unavailable   │
│                                                 │
│  [Retry Failed] 🔄 [Export CSV] 📥             │
└─────────────────────────────────────────────────┘
```

---

### 3.2 Backend Requirements (Python Docker)

#### 3.2.1 Technology Stack

**Core Technologies:**
- **Framework**: FastAPI 0.104+
- **Language**: Python 3.11+
- **Container**: Docker with Alpine Linux
- **Web Server**: Uvicorn
- **Database**: PostgreSQL 15+ (connection via psycopg2)
- **HTTP Client**: httpx (async support)
- **Task Queue**: Optional Celery for large batches
- **WebSocket**: FastAPI WebSocket for real-time updates

#### 3.2.2 API Endpoints

**POST `/api/campaigns/send`**

Request:
```json
{
  "fromEmail": "deep@championsaccelerator.com",
  "fromName": "Sreedeep Surapaneni",
  "subject": "Partnership with {{company}}",
  "body": "Hi {{firstName}},\n\nI'm reaching out...",
  "recipients": [
    {
      "email": "john@startup.com",
      "name": "John Doe",
      "company": "Startup Inc"
    }
  ]
}
```

Response:
```json
{
  "campaignId": "camp_abc123xyz",
  "status": "processing",
  "totalRecipients": 100,
  "message": "Campaign started successfully"
}
```

**GET `/api/campaigns/{campaignId}/status`**

Response:
```json
{
  "campaignId": "camp_abc123xyz",
  "status": "in_progress",
  "progress": {
    "total": 100,
    "processed": 45,
    "successful": 43,
    "failed": 2,
    "remaining": 55,
    "currentRecipient": "john@example.com",
    "percentComplete": 45,
    "estimatedTimeRemaining": 200
  }
}
```

**WebSocket `/ws/campaigns/{campaignId}`**

Messages:
```json
{
  "type": "progress",
  "data": {
    "processed": 46,
    "successful": 44,
    "failed": 2,
    "currentRecipient": "jane@example.com",
    "percentComplete": 46
  }
}
```

**GET `/api/campaigns/{campaignId}/results`**

Response:
```json
{
  "campaignId": "camp_abc123xyz",
  "status": "completed",
  "summary": {
    "totalProcessed": 100,
    "successful": 95,
    "failed": 5,
    "successRate": 95.0,
    "duration": 514,
    "startedAt": "2026-02-03T10:00:00Z",
    "completedAt": "2026-02-03T10:08:34Z"
  },
  "results": {
    "successful": [
      "john@startup.com",
      "jane@tech.io"
    ],
    "failed": [
      {
        "email": "invalid@bounce.com",
        "name": "Invalid User",
        "reason": "SMTP error: Mailbox unavailable",
        "attemptedAt": "2026-02-03T10:05:12Z"
      }
    ]
  }
}
```

#### 3.2.3 Core Loop Logic

**Python Orchestration Flow:**

```python
async def process_campaign(campaign_id: str, campaign_data: dict):
    """
    Main orchestration function that loops through recipients
    """
    
    # Initialize campaign state
    campaign = {
        "id": campaign_id,
        "total": len(campaign_data["recipients"]),
        "processed": 0,
        "successful": 0,
        "failed": 0,
        "results": {"successful": [], "failed": []}
    }
    
    # Save initial state to database
    await db.save_campaign(campaign)
    
    # Loop through each recipient
    for index, recipient in enumerate(campaign_data["recipients"]):
        
        # Update current recipient
        campaign["currentRecipient"] = recipient["email"]
        await broadcast_progress(campaign_id, campaign)
        
        try:
            # Call AI email webhook
            result = await call_email_webhook(
                from_email=campaign_data["fromEmail"],
                from_name=campaign_data["fromName"],
                subject=campaign_data["subject"],
                body=campaign_data["body"],
                recipient=recipient
            )
            
            # Wait for response
            if result["success"]:
                campaign["successful"] += 1
                campaign["results"]["successful"].append(recipient["email"])
                
                # Log to database
                await db.log_success(campaign_id, recipient, result)
            else:
                campaign["failed"] += 1
                campaign["results"]["failed"].append({
                    "email": recipient["email"],
                    "name": recipient["name"],
                    "reason": result.get("error", "Unknown error")
                })
                
                # Log failure to database
                await db.log_failure(campaign_id, recipient, result)
        
        except Exception as e:
            # Handle any errors
            campaign["failed"] += 1
            campaign["results"]["failed"].append({
                "email": recipient["email"],
                "name": recipient["name"],
                "reason": str(e)
            })
            
            # Log exception
            await db.log_error(campaign_id, recipient, str(e))
        
        # Update progress
        campaign["processed"] += 1
        campaign["percentComplete"] = (campaign["processed"] / campaign["total"]) * 100
        
        # Broadcast progress via WebSocket
        await broadcast_progress(campaign_id, campaign)
        
        # Rate limiting: Wait 3 seconds before next
        await asyncio.sleep(3)
    
    # Mark campaign as complete
    campaign["status"] = "completed"
    await db.update_campaign_status(campaign_id, "completed")
    
    # Final broadcast
    await broadcast_complete(campaign_id, campaign)
    
    return campaign
```

**Key Features:**
- ✅ Sequential processing (one email at a time)
- ✅ Waits for webhook response before proceeding
- ✅ Error handling per recipient (doesn't stop on failure)
- ✅ Real-time progress updates via WebSocket
- ✅ Database logging after each send
- ✅ Rate limiting (3 seconds between sends)
- ✅ State persistence (survives restarts)

#### 3.2.4 Webhook Calling Logic

**Call Email Writer Webhook:**

```python
async def call_email_webhook(
    from_email: str,
    from_name: str,
    subject: str,
    body: str,
    recipient: dict
) -> dict:
    """
    Calls the AI email webhook for a single recipient
    
    Returns:
        {
            "success": True/False,
            "messageId": "msg_123",
            "sentAt": "2026-02-03T10:05:00Z",
            "error": "Error message if failed"
        }
    """
    
    webhook_url = os.getenv("EMAIL_WEBHOOK_URL")
    timeout = 120  # 2 minutes timeout
    
    payload = {
        "fromEmail": from_email,
        "fromName": from_name,
        "subject": subject,
        "body": body,
        "recipient": recipient  # Single recipient object
    }
    
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.post(
                webhook_url,
                json=payload,
                headers={"Content-Type": "application/json"}
            )
            
            response.raise_for_status()
            result = response.json()
            
            return {
                "success": True,
                "messageId": result.get("messageId"),
                "sentAt": datetime.utcnow().isoformat(),
                "recipient": recipient["email"]
            }
    
    except httpx.HTTPError as e:
        return {
            "success": False,
            "error": f"HTTP error: {str(e)}",
            "recipient": recipient["email"]
        }
    
    except Exception as e:
        return {
            "success": False,
            "error": f"Unexpected error: {str(e)}",
            "recipient": recipient["email"]
        }
```

**Retry Logic (Optional):**

```python
async def call_email_webhook_with_retry(
    max_retries: int = 3,
    **kwargs
) -> dict:
    """
    Calls webhook with exponential backoff retry
    """
    
    for attempt in range(max_retries):
        result = await call_email_webhook(**kwargs)
        
        if result["success"]:
            return result
        
        # Exponential backoff
        if attempt < max_retries - 1:
            wait_time = (2 ** attempt) * 2  # 2s, 4s, 8s
            await asyncio.sleep(wait_time)
    
    # All retries failed
    return result
```

---

### 3.3 AI Webhook Requirements (n8n)

#### 3.3.1 Webhook Structure

**Endpoint:** `/webhook/email-writer-sender`

**Input (Single Recipient):**
```json
{
  "fromEmail": "deep@championsaccelerator.com",
  "fromName": "Sreedeep Surapaneni",
  "subject": "Partnership with {{company}}",
  "body": "Hi {{firstName}}...",
  "recipient": {
    "email": "john@startup.com",
    "name": "John Doe",
    "company": "Startup Inc"
  }
}
```

**Output:**
```json
{
  "success": true,
  "messageId": "msg_abc123",
  "recipientEmail": "john@startup.com",
  "sentAt": "2026-02-03T10:05:00Z"
}
```

Or on failure:
```json
{
  "success": false,
  "error": "SMTP error: Connection timeout",
  "recipientEmail": "john@startup.com",
  "attemptedAt": "2026-02-03T10:05:00Z"
}
```

#### 3.3.2 Workflow Steps

**n8n Workflow Nodes:**

1. **Webhook Trigger**
   - Receives single recipient data
   - Path: `/webhook/email-writer-sender`
   - Method: POST

2. **Extract & Personalize**
   - Code node to personalize email
   - Replace {{firstName}}, {{company}}, {{name}}
   - Extract first name from full name

3. **Send Email (SMTP)**
   - Use extracted/personalized data
   - Send via SMTP
   - Return message ID

4. **Log to PostgreSQL**
   - Insert into email_logs table
   - Store success/failure status

5. **Return Response**
   - Format success/failure response
   - Return to Python caller

**Workflow Pseudo-code:**
```javascript
// Node 1: Webhook receives data
const data = $json.body;

// Node 2: Personalize
const firstName = data.recipient.name.split(' ')[0];
const subject = data.subject
  .replace(/{{firstName}}/g, firstName)
  .replace(/{{name}}/g, data.recipient.name)
  .replace(/{{company}}/g, data.recipient.company);

const body = data.body
  .replace(/{{firstName}}/g, firstName)
  .replace(/{{name}}/g, data.recipient.name)
  .replace(/{{company}}/g, data.recipient.company);

// Node 3: Send via SMTP
const result = await smtp.send({
  from: data.fromEmail,
  fromName: data.fromName,
  to: data.recipient.email,
  subject: subject,
  body: body
});

// Node 4: Log to database
await postgres.execute(`
  INSERT INTO email_logs (
    campaign_id, recipient_email, recipient_name, 
    company, subject, sent_at, status, message_id
  ) VALUES ($1, $2, $3, $4, $5, NOW(), 'sent', $6)
`);

// Node 5: Return response
return {
  success: true,
  messageId: result.messageId,
  recipientEmail: data.recipient.email,
  sentAt: new Date().toISOString()
};
```

---

### 3.4 Database Schema

#### 3.4.1 Tables

**campaigns table:**
```sql
CREATE TABLE campaigns (
    id VARCHAR(50) PRIMARY KEY,
    user_id VARCHAR(50),
    from_email VARCHAR(255) NOT NULL,
    from_name VARCHAR(255) NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    total_recipients INTEGER NOT NULL,
    processed INTEGER DEFAULT 0,
    successful INTEGER DEFAULT 0,
    failed INTEGER DEFAULT 0,
    status VARCHAR(20) DEFAULT 'pending',
    started_at TIMESTAMP DEFAULT NOW(),
    completed_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_campaigns_status ON campaigns(status);
CREATE INDEX idx_campaigns_user_id ON campaigns(user_id);
```

**email_logs table:**
```sql
CREATE TABLE email_logs (
    id SERIAL PRIMARY KEY,
    campaign_id VARCHAR(50) REFERENCES campaigns(id),
    recipient_email VARCHAR(255) NOT NULL,
    recipient_name VARCHAR(255),
    company VARCHAR(255),
    subject TEXT,
    status VARCHAR(20) NOT NULL,
    message_id VARCHAR(255),
    error_message TEXT,
    sent_at TIMESTAMP DEFAULT NOW(),
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_email_logs_campaign ON email_logs(campaign_id);
CREATE INDEX idx_email_logs_status ON email_logs(status);
CREATE INDEX idx_email_logs_email ON email_logs(recipient_email);
```

**recipients table (uploaded data):**
```sql
CREATE TABLE recipients (
    id SERIAL PRIMARY KEY,
    campaign_id VARCHAR(50) REFERENCES campaigns(id),
    email VARCHAR(255) NOT NULL,
    name VARCHAR(255) NOT NULL,
    company VARCHAR(255),
    position INTEGER NOT NULL,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_recipients_campaign ON recipients(campaign_id);
```

---

## 4. User Flows

### 4.1 Happy Path Flow

```
1. User opens React frontend
   ↓
2. User fills in sender details:
   - Email: deep@championsaccelerator.com
   - Name: Sreedeep Surapaneni
   - Subject: "Partnership with {{company}}"
   - Body: "Hi {{firstName}},..."
   ↓
3. User uploads Excel file with 50 recipients
   ↓
4. Frontend validates file format
   ✅ All emails valid
   ✅ All names present
   ↓
5. User clicks "Send Emails"
   ↓
6. Frontend sends POST to /api/campaigns/send
   ↓
7. Python backend:
   - Generates campaign ID
   - Saves to database
   - Returns campaign ID
   - Starts background processing
   ↓
8. Frontend establishes WebSocket connection
   ↓
9. Python loops through recipients:
   
   For Recipient 1:
   - Calls webhook with recipient data
   - Waits for success response
   - Updates database
   - Broadcasts progress via WebSocket
   - Frontend shows: "1/50 sent (2%)"
   - Waits 3 seconds
   
   For Recipient 2:
   - Calls webhook with recipient data
   - Waits for success response
   - Updates database
   - Broadcasts progress
   - Frontend shows: "2/50 sent (4%)"
   - Waits 3 seconds
   
   ... continues for all 50 recipients
   ↓
10. All recipients processed
   ↓
11. Python marks campaign as "completed"
   ↓
12. Frontend shows results dashboard:
   ✅ 48 successful
   ❌ 2 failed
   📊 96% success rate
   ⏱️ Duration: 2 minutes 40 seconds
   ↓
13. User downloads full report (CSV)
```

### 4.2 Error Handling Flow

```
Scenario: Recipient 15's email fails

1. Python calls webhook for recipient 15
   ↓
2. Webhook returns error:
   {
     "success": false,
     "error": "SMTP error: Mailbox unavailable"
   }
   ↓
3. Python:
   - Logs failure to database
   - Increments failed counter
   - Adds to failed list
   - Broadcasts progress update
   - CONTINUES to recipient 16 (doesn't stop)
   ↓
4. Frontend shows:
   "Processing: 15/50 (30%)"
   "Successful: 14"
   "Failed: 1"
   ↓
5. Loop continues normally for remaining recipients
   ↓
6. At the end, user sees:
   - 49 successful
   - 1 failed (recipient 15)
   - Can retry just the failed one
```

---

## 5. Technical Specifications

### 5.1 Docker Configuration

**Dockerfile:**
```dockerfile
FROM python:3.11-alpine

WORKDIR /app

# Install dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application
COPY . .

# Expose port
EXPOSE 8000

# Run application
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
```

**docker-compose.yml:**
```yaml
version: '3.8'

services:
  backend:
    build: ./backend
    ports:
      - "8000:8000"
    environment:
      - DATABASE_URL=postgresql://user:pass@postgres:5432/emaildb
      - EMAIL_WEBHOOK_URL=https://n8n-instance.com/webhook/email-writer-sender
      - REDIS_URL=redis://redis:6379
    depends_on:
      - postgres
      - redis
  
  postgres:
    image: postgres:15-alpine
    environment:
      - POSTGRES_USER=user
      - POSTGRES_PASSWORD=pass
      - POSTGRES_DB=emaildb
    volumes:
      - postgres_data:/var/lib/postgresql/data
  
  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
  
  frontend:
    build: ./frontend
    ports:
      - "3000:3000"
    environment:
      - REACT_APP_API_URL=http://localhost:8000

volumes:
  postgres_data:
```

### 5.2 Environment Variables

**Backend (.env):**
```bash
# Database
DATABASE_URL=postgresql://user:pass@localhost:5432/emaildb

# n8n Webhook
EMAIL_WEBHOOK_URL=https://your-n8n.com/webhook/email-writer-sender

# Redis (for session/caching)
REDIS_URL=redis://localhost:6379

# Rate Limiting
RATE_LIMIT_DELAY=3  # seconds between emails

# Retry Configuration
MAX_RETRIES=3
RETRY_DELAY=2  # seconds

# CORS
CORS_ORIGINS=http://localhost:3000,https://app.yourdomain.com

# Logging
LOG_LEVEL=INFO
```

**Frontend (.env):**
```bash
REACT_APP_API_URL=http://localhost:8000
REACT_APP_WS_URL=ws://localhost:8000
REACT_APP_MAX_FILE_SIZE=5242880  # 5MB in bytes
REACT_APP_MAX_RECIPIENTS=1000
```

---

## 6. Success Metrics

### 6.1 Performance Metrics

| Metric | Target | Measurement |
|--------|--------|-------------|
| Email Send Rate | 20 emails/minute | Time between sends |
| API Response Time | < 200ms | P95 latency |
| WebSocket Latency | < 100ms | Message delay |
| Success Rate | > 95% | Successful/Total |
| System Uptime | > 99.9% | Downtime tracking |

### 6.2 User Experience Metrics

| Metric | Target | Measurement |
|--------|--------|-------------|
| Excel Upload Time | < 2 seconds | File processing time |
| Progress Update Frequency | Every send | WebSocket messages |
| Campaign Start Time | < 1 second | From submit to first send |
| UI Responsiveness | < 100ms | User interaction delay |

---

## 7. Security & Compliance

### 7.1 Security Requirements

**Authentication:**
- JWT-based authentication for API
- Secure session management
- Rate limiting per user

**Data Protection:**
- HTTPS only (TLS 1.3)
- Encrypted database connections
- Secure environment variable storage

**Input Validation:**
- Email format validation
- File type verification
- SQL injection prevention
- XSS protection

### 7.2 Email Compliance

**CAN-SPAM Compliance:**
- Include unsubscribe link in templates
- Display sender's physical address
- Honor opt-out requests within 10 days

**GDPR Compliance:**
- Obtain explicit consent before sending
- Allow data export/deletion
- Log consent timestamps

---

## 8. Development Phases

### Phase 1: MVP (Week 1-2)
- ✅ Basic React frontend (form + file upload)
- ✅ Python FastAPI backend (loop logic)
- ✅ n8n webhook (simple SMTP send)
- ✅ PostgreSQL setup
- ✅ Basic progress tracking

### Phase 2: Enhanced Features (Week 3-4)
- ✅ Real-time WebSocket updates
- ✅ Results dashboard with analytics
- ✅ Retry failed emails
- ✅ Export reports (CSV/PDF)
- ✅ Error handling & logging

### Phase 3: Production Ready (Week 5-6)
- ✅ Docker containerization
- ✅ Security hardening
- ✅ Performance optimization
- ✅ Monitoring & alerts
- ✅ Documentation

---

## 9. Testing Strategy

### 9.1 Unit Tests
- Python functions (95% coverage target)
- React components (80% coverage target)
- API endpoints

### 9.2 Integration Tests
- Frontend ↔ Backend API
- Backend ↔ Webhook
- Webhook ↔ SMTP/Database

### 9.3 E2E Tests
- Complete user flows
- Error scenarios
- Large batch processing (1000 recipients)

---

## 10. Deployment

### 10.1 Infrastructure

**Production Environment:**
- **Frontend**: Vercel/Netlify
- **Backend**: AWS ECS / Google Cloud Run
- **Database**: AWS RDS PostgreSQL
- **Redis**: AWS ElastiCache
- **n8n**: Self-hosted on AWS EC2

### 10.2 CI/CD Pipeline

```
GitHub Push
    ↓
GitHub Actions
    ↓
Run Tests
    ↓
Build Docker Images
    ↓
Push to Container Registry
    ↓
Deploy to Production
    ↓
Health Check
    ↓
Rollback if Failed
```

---

## 11. Monitoring & Logging

### 11.1 Metrics to Track

**Application Metrics:**
- Campaign start/completion rate
- Email send success/failure rate
- Average processing time per email
- API endpoint response times
- WebSocket connection count

**Infrastructure Metrics:**
- CPU/Memory usage
- Database connections
- Queue depth
- Network throughput

### 11.2 Logging

**Log Levels:**
- **ERROR**: Failed email sends, API errors, exceptions
- **WARNING**: Slow responses, retry attempts
- **INFO**: Campaign starts/completions, milestones
- **DEBUG**: Detailed execution flow

**Log Format:**
```json
{
  "timestamp": "2026-02-03T10:05:23Z",
  "level": "INFO",
  "service": "email-orchestrator",
  "campaignId": "camp_abc123",
  "message": "Email sent successfully",
  "data": {
    "recipientEmail": "john@startup.com",
    "messageId": "msg_xyz789"
  }
}
```

---

## 12. Future Enhancements

### 12.1 Short Term (3-6 months)
- 📧 Email template library
- 📊 Analytics dashboard (open rates, click rates)
- 🔄 A/B testing for subject lines
- 📅 Scheduled campaigns
- 👥 Team collaboration features

### 12.2 Long Term (6-12 months)
- 🤖 AI-powered email optimization
- 🎯 Smart send time optimization
- 📱 Mobile app (iOS/Android)
- 🔗 CRM integrations (Salesforce, HubSpot)
- 📈 Advanced reporting & insights

---

## 13. Appendix

### 13.1 Example API Calls

**Start Campaign:**
```bash
curl -X POST http://localhost:8000/api/campaigns/send \
  -H "Content-Type: application/json" \
  -d '{
    "fromEmail": "deep@championsaccelerator.com",
    "fromName": "Sreedeep Surapaneni",
    "subject": "Partnership Opportunity",
    "body": "Hi {{firstName}}...",
    "recipients": [
      {"email": "john@startup.com", "name": "John Doe", "company": "Startup Inc"}
    ]
  }'
```

**Get Status:**
```bash
curl http://localhost:8000/api/campaigns/camp_abc123/status
```

### 13.2 Excel Template

Download sample: [bulk_email_template.xlsx]

Required format:
```
| email                    | name              | company              |
|--------------------------|-------------------|----------------------|
| john.doe@startup.com     | John Doe          | Startup Inc          |
| jane.smith@tech.io       | Jane Smith        | Tech Corp            |
| alex.kumar@growth.com    | Alex Kumar        | Growth Co            |
```

---

**Document Version:** 1.0
**Last Updated:** February 3, 2026
**Author:** Product Team
**Status:** Approved for Development

---

## Quick Summary

**What it does:** 
Simple bulk email system with Python doing the looping, AI handling personalization, and React for the UI.

**Key Innovation:**
Python orchestrates everything sequentially - no complex async workflows needed. Just loop → call webhook → wait for response → next email.

**User Experience:**
Upload Excel → Fill form → Click send → Watch progress → Get results

**Tech Stack:**
React + Python FastAPI + n8n Webhook + PostgreSQL + Docker
