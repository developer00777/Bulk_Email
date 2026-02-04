import React, { useState, useEffect, useRef } from 'react';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000';
const WS_URL = process.env.REACT_APP_WS_URL || 'ws://localhost:8000';

function App() {
  const [fromEmail, setFromEmail] = useState('');
  const [fromName, setFromName] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [tone, setTone] = useState('professional');
  const [file, setFile] = useState(null);
  const [fileName, setFileName] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [campaignId, setCampaignId] = useState(null);
  const [progress, setProgress] = useState(null);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const wsRef = useRef(null);

  useEffect(() => {
    if (campaignId && !results) {
      const ws = new WebSocket(`${WS_URL}/ws/campaigns/${campaignId}`);

      ws.onopen = () => {
        console.log('WebSocket connected');
      };

      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.type === 'progress' || data.type === 'initial') {
          setProgress(data.data);
          if (data.data.status === 'completed') {
            fetchResults(campaignId);
          }
        }
      };

      ws.onerror = (error) => {
        console.error('WebSocket error:', error);
      };

      ws.onclose = () => {
        console.log('WebSocket disconnected');
      };

      wsRef.current = ws;

      return () => {
        if (wsRef.current) {
          wsRef.current.close();
        }
      };
    }
  }, [campaignId, results]);

  const fetchResults = async (id) => {
    try {
      const response = await fetch(`${API_URL}/api/campaigns/${id}/results`);
      const data = await response.json();
      setResults(data);
      setIsLoading(false);
    } catch (err) {
      console.error('Error fetching results:', err);
    }
  };

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    if (selectedFile) {
      const validTypes = ['.xlsx', '.xls', '.csv'];
      const fileExt = selectedFile.name.substring(selectedFile.name.lastIndexOf('.'));
      if (!validTypes.includes(fileExt.toLowerCase())) {
        setError('Please upload a valid Excel (.xlsx, .xls) or CSV file');
        return;
      }
      setFile(selectedFile);
      setFileName(selectedFile.name);
      setError('');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!fromEmail || !fromName || !subject || !body || !file) {
      setError('Please fill in all fields and upload an Excel file');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(fromEmail)) {
      setError('Please enter a valid email address');
      return;
    }

    setIsLoading(true);
    setProgress(null);
    setResults(null);

    const formData = new FormData();
    formData.append('fromEmail', fromEmail);
    formData.append('fromName', fromName);
    formData.append('subject', subject);
    formData.append('body', body);
    formData.append('tone', tone);
    formData.append('file', file);

    try {
      const response = await fetch(`${API_URL}/api/campaigns/send`, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || 'Failed to start campaign');
      }

      const data = await response.json();
      setCampaignId(data.campaignId);
    } catch (err) {
      setError(err.message);
      setIsLoading(false);
    }
  };

  const resetForm = () => {
    setFromEmail('');
    setFromName('');
    setSubject('');
    setBody('');
    setTone('professional');
    setFile(null);
    setFileName('');
    setCampaignId(null);
    setProgress(null);
    setResults(null);
    setError('');
    setIsLoading(false);
  };

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        <h1 style={styles.title}>Bulk Email Sender</h1>
        <p style={styles.subtitle}>AI-Powered Email Campaign System</p>

        {!campaignId && !results && (
          <form onSubmit={handleSubmit} style={styles.form}>
            <div style={styles.row}>
              <div style={styles.formGroup}>
                <label style={styles.label}>From Email *</label>
                <input
                  type="email"
                  value={fromEmail}
                  onChange={(e) => setFromEmail(e.target.value)}
                  placeholder="your@email.com"
                  style={styles.input}
                  disabled={isLoading}
                />
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>From Name *</label>
                <input
                  type="text"
                  value={fromName}
                  onChange={(e) => setFromName(e.target.value)}
                  placeholder="Your Name"
                  style={styles.input}
                  disabled={isLoading}
                />
              </div>
            </div>

            <div style={styles.formGroup}>
              <label style={styles.label}>Subject *</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Email subject - use {{name}}, {{firstName}}, {{company}} for personalization"
                style={styles.input}
                disabled={isLoading}
              />
            </div>

            <div style={styles.formGroup}>
              <label style={styles.label}>Email Body / Key Points *</label>
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Write your email content or key points. The AI will compose a professional email based on this.

Use placeholders for personalization:
- {{name}} - Full name
- {{firstName}} - First name only
- {{company}} - Company name"
                style={styles.textarea}
                rows={6}
                disabled={isLoading}
              />
            </div>

            <div style={styles.formGroup}>
              <label style={styles.label}>Tone</label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                style={styles.select}
                disabled={isLoading}
              >
                <option value="professional">Professional</option>
                <option value="friendly">Friendly</option>
                <option value="formal">Formal</option>
                <option value="casual">Casual</option>
                <option value="urgent">Urgent</option>
                <option value="persuasive">Persuasive</option>
              </select>
            </div>

            <div style={styles.formGroup}>
              <label style={styles.label}>Recipients Excel File *</label>
              <div style={styles.fileInputContainer}>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileChange}
                  style={styles.fileInputHidden}
                  id="fileInput"
                  disabled={isLoading}
                />
                <label htmlFor="fileInput" style={styles.fileInputLabel}>
                  {fileName || 'Choose File (.xlsx, .xls, .csv)'}
                </label>
              </div>
              <p style={styles.hint}>
                Excel file must contain an 'email' column. Optional columns: 'name', 'company'
              </p>
            </div>

            {error && <div style={styles.error}>{error}</div>}

            <button
              type="submit"
              style={isLoading ? { ...styles.button, ...styles.buttonDisabled } : styles.button}
              disabled={isLoading}
            >
              {isLoading ? 'Starting Campaign...' : 'Send Emails'}
            </button>
          </form>
        )}

        {progress && !results && (
          <div style={styles.progressContainer}>
            <h2 style={styles.progressTitle}>Sending Emails...</h2>

            <div style={styles.progressBar}>
              <div
                style={{
                  ...styles.progressFill,
                  width: `${progress.percentComplete || 0}%`,
                }}
              />
            </div>
            <p style={styles.progressText}>
              {Math.round(progress.percentComplete || 0)}% Complete
            </p>

            <div style={styles.statsGrid4}>
              <div style={styles.statBox}>
                <span style={styles.statNumber}>{progress.processed || 0}</span>
                <span style={styles.statLabel}>Processed</span>
              </div>
              <div style={{ ...styles.statBox, ...styles.statSuccess }}>
                <span style={styles.statNumber}>{progress.successful || 0}</span>
                <span style={styles.statLabel}>Successful</span>
              </div>
              <div style={{ ...styles.statBox, ...styles.statFailed }}>
                <span style={styles.statNumber}>{progress.failed || 0}</span>
                <span style={styles.statLabel}>Failed</span>
              </div>
              <div style={{ ...styles.statBox, ...styles.statUndeliverable }}>
                <span style={styles.statNumber}>{progress.undeliverable || 0}</span>
                <span style={styles.statLabel}>Undeliverable</span>
              </div>
            </div>

            {progress.currentRecipient && (
              <p style={styles.currentRecipient}>
                Currently sending to: <strong>{progress.currentRecipient}</strong>
              </p>
            )}
          </div>
        )}

        {results && (
          <div style={styles.resultsContainer}>
            <h2 style={styles.resultsTitle}>Campaign Complete!</h2>

            <div style={styles.summaryGrid5}>
              <div style={styles.summaryBox}>
                <span style={styles.summaryNumber}>{results.summary.totalProcessed}</span>
                <span style={styles.summaryLabel}>Total Processed</span>
              </div>
              <div style={{ ...styles.summaryBox, ...styles.summarySuccess }}>
                <span style={styles.summaryNumber}>{results.summary.successful}</span>
                <span style={styles.summaryLabel}>Successful</span>
              </div>
              <div style={{ ...styles.summaryBox, ...styles.summaryFailed }}>
                <span style={styles.summaryNumber}>{results.summary.failed}</span>
                <span style={styles.summaryLabel}>Failed</span>
              </div>
              <div style={{ ...styles.summaryBox, ...styles.summaryUndeliverable }}>
                <span style={styles.summaryNumber}>{results.summary.undeliverable || 0}</span>
                <span style={styles.summaryLabel}>Undeliverable</span>
              </div>
              <div style={styles.summaryBox}>
                <span style={styles.summaryNumber}>
                  {Math.round(results.summary.successRate)}%
                </span>
                <span style={styles.summaryLabel}>Success Rate</span>
              </div>
            </div>

            {results.results.undeliverable && results.results.undeliverable.length > 0 && (
              <div style={styles.undeliverableSection}>
                <h3 style={styles.undeliverableTitle}>Undeliverable Emails ({results.results.undeliverable.length})</h3>
                <div style={styles.failedList}>
                  {results.results.undeliverable.map((item, index) => (
                    <div key={index} style={styles.failedItem}>
                      <span style={styles.failedEmail}>{item.email}</span>
                      <span style={styles.undeliverableReason}>{item.reason}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {results.results.failed.length > 0 && (
              <div style={styles.failedSection}>
                <h3 style={styles.failedTitle}>Failed Emails ({results.results.failed.length})</h3>
                <div style={styles.failedList}>
                  {results.results.failed.map((item, index) => (
                    <div key={index} style={styles.failedItem}>
                      <span style={styles.failedEmail}>{item.email}</span>
                      <span style={styles.failedReason}>{item.reason}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button onClick={resetForm} style={styles.newCampaignButton}>
              Start New Campaign
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const styles = {
  container: {
    minHeight: '100vh',
    backgroundColor: '#f5f7fa',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '20px',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: '12px',
    boxShadow: '0 4px 20px rgba(0, 0, 0, 0.1)',
    padding: '40px',
    width: '100%',
    maxWidth: '700px',
  },
  title: {
    fontSize: '28px',
    fontWeight: '700',
    color: '#1a1a2e',
    margin: '0 0 8px 0',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: '14px',
    color: '#666',
    margin: '0 0 32px 0',
    textAlign: 'center',
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
  row: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '16px',
  },
  formGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  label: {
    fontSize: '14px',
    fontWeight: '600',
    color: '#333',
  },
  input: {
    padding: '12px 16px',
    fontSize: '16px',
    border: '1px solid #ddd',
    borderRadius: '8px',
    outline: 'none',
    transition: 'border-color 0.2s',
  },
  textarea: {
    padding: '12px 16px',
    fontSize: '16px',
    border: '1px solid #ddd',
    borderRadius: '8px',
    outline: 'none',
    resize: 'vertical',
    fontFamily: 'inherit',
    lineHeight: '1.5',
  },
  select: {
    padding: '12px 16px',
    fontSize: '16px',
    border: '1px solid #ddd',
    borderRadius: '8px',
    outline: 'none',
    backgroundColor: '#fff',
    cursor: 'pointer',
  },
  fileInputContainer: {
    position: 'relative',
  },
  fileInputHidden: {
    position: 'absolute',
    opacity: 0,
    width: '100%',
    height: '100%',
    cursor: 'pointer',
  },
  fileInputLabel: {
    display: 'block',
    padding: '12px 16px',
    fontSize: '16px',
    border: '2px dashed #ddd',
    borderRadius: '8px',
    textAlign: 'center',
    color: '#666',
    cursor: 'pointer',
    transition: 'all 0.2s',
  },
  hint: {
    fontSize: '12px',
    color: '#888',
    margin: '4px 0 0 0',
  },
  error: {
    backgroundColor: '#fee',
    color: '#c00',
    padding: '12px',
    borderRadius: '8px',
    fontSize: '14px',
  },
  button: {
    padding: '14px 24px',
    fontSize: '16px',
    fontWeight: '600',
    color: '#fff',
    backgroundColor: '#4f46e5',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    transition: 'background-color 0.2s',
  },
  buttonDisabled: {
    backgroundColor: '#999',
    cursor: 'not-allowed',
  },
  progressContainer: {
    textAlign: 'center',
  },
  progressTitle: {
    fontSize: '20px',
    fontWeight: '600',
    color: '#333',
    marginBottom: '24px',
  },
  progressBar: {
    width: '100%',
    height: '12px',
    backgroundColor: '#e5e7eb',
    borderRadius: '6px',
    overflow: 'hidden',
    marginBottom: '8px',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#4f46e5',
    transition: 'width 0.3s ease',
  },
  progressText: {
    fontSize: '14px',
    color: '#666',
    marginBottom: '24px',
  },
  statsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: '16px',
    marginBottom: '24px',
  },
  statsGrid4: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, 1fr)',
    gap: '12px',
    marginBottom: '24px',
  },
  statBox: {
    backgroundColor: '#f5f7fa',
    padding: '16px',
    borderRadius: '8px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
  },
  statSuccess: {
    backgroundColor: '#ecfdf5',
  },
  statFailed: {
    backgroundColor: '#fef2f2',
  },
  statUndeliverable: {
    backgroundColor: '#fef3c7',
  },
  statNumber: {
    fontSize: '24px',
    fontWeight: '700',
    color: '#333',
  },
  statLabel: {
    fontSize: '12px',
    color: '#666',
    marginTop: '4px',
  },
  currentRecipient: {
    fontSize: '14px',
    color: '#666',
  },
  resultsContainer: {
    textAlign: 'center',
  },
  resultsTitle: {
    fontSize: '24px',
    fontWeight: '700',
    color: '#059669',
    marginBottom: '24px',
  },
  summaryGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, 1fr)',
    gap: '16px',
    marginBottom: '24px',
  },
  summaryGrid5: {
    display: 'grid',
    gridTemplateColumns: 'repeat(5, 1fr)',
    gap: '12px',
    marginBottom: '24px',
  },
  summaryBox: {
    backgroundColor: '#f5f7fa',
    padding: '16px',
    borderRadius: '8px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
  },
  summarySuccess: {
    backgroundColor: '#ecfdf5',
  },
  summaryFailed: {
    backgroundColor: '#fef2f2',
  },
  summaryUndeliverable: {
    backgroundColor: '#fef3c7',
  },
  summaryNumber: {
    fontSize: '32px',
    fontWeight: '700',
    color: '#333',
  },
  summaryLabel: {
    fontSize: '14px',
    color: '#666',
    marginTop: '4px',
  },
  failedSection: {
    backgroundColor: '#fef2f2',
    padding: '20px',
    borderRadius: '8px',
    marginBottom: '24px',
    textAlign: 'left',
  },
  failedTitle: {
    fontSize: '16px',
    fontWeight: '600',
    color: '#991b1b',
    marginBottom: '12px',
  },
  failedList: {
    maxHeight: '200px',
    overflowY: 'auto',
  },
  failedItem: {
    display: 'flex',
    flexDirection: 'column',
    padding: '8px 0',
    borderBottom: '1px solid #fecaca',
  },
  failedEmail: {
    fontSize: '14px',
    fontWeight: '500',
    color: '#333',
  },
  failedReason: {
    fontSize: '12px',
    color: '#991b1b',
    marginTop: '2px',
  },
  undeliverableSection: {
    backgroundColor: '#fef3c7',
    padding: '20px',
    borderRadius: '8px',
    marginBottom: '16px',
    textAlign: 'left',
  },
  undeliverableTitle: {
    fontSize: '16px',
    fontWeight: '600',
    color: '#92400e',
    marginBottom: '12px',
  },
  undeliverableReason: {
    fontSize: '12px',
    color: '#92400e',
    marginTop: '2px',
  },
  newCampaignButton: {
    padding: '14px 24px',
    fontSize: '16px',
    fontWeight: '600',
    color: '#fff',
    backgroundColor: '#4f46e5',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
  },
};

export default App;
