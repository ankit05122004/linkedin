// Tab switching
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    const tabName = tab.dataset.tab;
    
    // Update active tab
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    
    // Update active content
    document.querySelectorAll('.tab-content').forEach(content => {
      content.classList.remove('active');
    });
    document.getElementById(tabName).classList.add('active');
  });
});

// Load saved data
async function loadData() {
  const data = await chrome.storage.local.get([
    'filters', 'appliedJobs', 'settings', 'stats'
  ]);
  
  // Load filters
  if (data.filters) {
    document.getElementById('keywords').value = data.filters.keywords || '';
    document.getElementById('location').value = data.filters.location || '';
    document.getElementById('experienceLevel').value = data.filters.experienceLevel || 'all';
    document.getElementById('maxApplications').value = data.filters.maxApplications || 10;
    
    // Load job types
    if (data.filters.jobTypes) {
      data.filters.jobTypes.forEach(type => {
        const checkbox = document.getElementById(type);
        if (checkbox) checkbox.checked = true;
      });
    }
  }
  
  // Load settings
  if (data.settings) {
    document.getElementById('resumeUrl').value = data.settings.resumeUrl || '';
    document.getElementById('coverLetter').value = data.settings.coverLetter || '';
    document.getElementById('applyDelay').value = data.settings.applyDelay || 3;
    document.getElementById('easyApplyOnly').checked = data.settings.easyApplyOnly !== false;
    document.getElementById('useOCR').checked = data.settings.useOCR || false;
  }
  
  // Load applied jobs
  if (data.appliedJobs && data.appliedJobs.length > 0) {
    displayJobs(data.appliedJobs);
  }
  
  // Update stats
  updateStats(data.appliedJobs || []);
  
  // Update filter summary
  updateFilterSummary(data.filters);
}

// Display jobs in dashboard
function displayJobs(jobs) {
  const jobList = document.getElementById('jobList');
  
  if (jobs.length === 0) {
    jobList.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📋</div>
        <p>No jobs applied yet</p>
      </div>
    `;
    return;
  }
  
  // Sort by date (newest first)
  jobs.sort((a, b) => new Date(b.appliedDate) - new Date(a.appliedDate));
  
  jobList.innerHTML = jobs.map(job => `
    <div class="job-item">
      <div class="job-title">${escapeHtml(job.title)}</div>
      <div class="job-company">${escapeHtml(job.company)}</div>
      <div class="job-location">📍 ${escapeHtml(job.location)}</div>
      <div class="job-date">Applied: ${formatDate(job.appliedDate)}</div>
      <span class="status ${job.status}">${job.status.toUpperCase()}</span>
    </div>
  `).join('');
}

// Update statistics
function updateStats(jobs) {
  const today = new Date().toDateString();
  const todayJobs = jobs.filter(job => 
    new Date(job.appliedDate).toDateString() === today
  );
  
  document.getElementById('totalApplied').textContent = jobs.length;
  document.getElementById('todayApplied').textContent = todayJobs.length;
}

// Update filter summary
function updateFilterSummary(filters) {
  const summary = document.getElementById('filterSummary');
  
  if (!filters) {
    summary.innerHTML = '<strong>Active Filters:</strong> None set';
    return;
  }
  
  const parts = [];
  if (filters.keywords) parts.push(`Keywords: ${filters.keywords}`);
  if (filters.location) parts.push(`Location: ${filters.location}`);
  if (filters.jobTypes && filters.jobTypes.length > 0) {
    parts.push(`Types: ${filters.jobTypes.join(', ')}`);
  }
  if (filters.experienceLevel && filters.experienceLevel !== 'all') {
    parts.push(`Level: ${filters.experienceLevel}`);
  }
  
  summary.innerHTML = parts.length > 0 
    ? `<strong>Active Filters:</strong><br>${parts.join(' • ')}` 
    : '<strong>Active Filters:</strong> None set';
}

// Save filters
async function saveFilters() {
  const jobTypes = [];
  document.querySelectorAll('.checkbox-item input[type="checkbox"]:checked').forEach(checkbox => {
    if (['fulltime', 'parttime', 'contract', 'internship'].includes(checkbox.id)) {
      jobTypes.push(checkbox.value);
    }
  });
  
  const filters = {
    keywords: document.getElementById('keywords').value,
    location: document.getElementById('location').value,
    jobTypes: jobTypes,
    experienceLevel: document.getElementById('experienceLevel').value,
    maxApplications: parseInt(document.getElementById('maxApplications').value)
  };
  
  await chrome.storage.local.set({ filters });
  updateFilterSummary(filters);
  showNotification('Filters saved successfully!');
}

// Save settings
document.getElementById('saveSettings').addEventListener('click', async () => {
  const settings = {
    resumeUrl: document.getElementById('resumeUrl').value,
    coverLetter: document.getElementById('coverLetter').value,
    applyDelay: parseInt(document.getElementById('applyDelay').value),
    easyApplyOnly: document.getElementById('easyApplyOnly').checked,
    useOCR: document.getElementById('useOCR').checked
  };
  
  await chrome.storage.local.set({ settings });
  showNotification('Settings saved successfully!');
});

// Start auto apply
document.getElementById('startAutoApply').addEventListener('click', async () => {
  await saveFilters();
  
  const filters = {
    keywords: document.getElementById('keywords').value,
    location: document.getElementById('location').value,
    jobTypes: [],
    experienceLevel: document.getElementById('experienceLevel').value,
    maxApplications: parseInt(document.getElementById('maxApplications').value)
  };
  
  document.querySelectorAll('.checkbox-item input[type="checkbox"]:checked').forEach(checkbox => {
    if (['fulltime', 'parttime', 'contract', 'internship'].includes(checkbox.id)) {
      filters.jobTypes.push(checkbox.value);
    }
  });
  
  // Get active tab
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  if (!tab.url.includes('linkedin.com/jobs')) {
    showNotification('Please navigate to LinkedIn Jobs page first!', 'error');
    return;
  }
  
  // Send message to content script
  chrome.tabs.sendMessage(tab.id, {
    action: 'startAutoApply',
    filters: filters
  });
  
  document.getElementById('startAutoApply').style.display = 'none';
  document.getElementById('stopAutoApply').style.display = 'block';
  
  showNotification('Auto-apply started!');
});

// Stop auto apply
document.getElementById('stopAutoApply').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  chrome.tabs.sendMessage(tab.id, {
    action: 'stopAutoApply'
  });
  
  document.getElementById('startAutoApply').style.display = 'block';
  document.getElementById('stopAutoApply').style.display = 'none';
  
  showNotification('Auto-apply stopped!');
});

// Export data to CSV
document.getElementById('exportData').addEventListener('click', async () => {
  const data = await chrome.storage.local.get(['appliedJobs']);
  const jobs = data.appliedJobs || [];
  
  if (jobs.length === 0) {
    showNotification('No data to export', 'error');
    return;
  }
  
  // Create CSV
  const headers = ['Title', 'Company', 'Location', 'Applied Date', 'Status', 'URL'];
  const rows = jobs.map(job => [
    job.title,
    job.company,
    job.location,
    job.appliedDate,
    job.status,
    job.url || ''
  ]);
  
  const csv = [
    headers.join(','),
    ...rows.map(row => row.map(cell => `"${cell}"`).join(','))
  ].join('\n');
  
  // Download
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `linkedin-jobs-${new Date().toISOString().split('T')[0]}.csv`;
  a.click();
  
  showNotification('Data exported successfully!');
});

// Clear all data
document.getElementById('clearData').addEventListener('click', async () => {
  if (confirm('Are you sure you want to clear all data? This cannot be undone.')) {
    await chrome.storage.local.clear();
    location.reload();
  }
});

// Helper functions
function showNotification(message, type = 'success') {
  const notification = document.createElement('div');
  notification.className = 'notification';
  notification.textContent = message;
  
  if (type === 'error') {
    notification.style.background = 'rgba(244, 67, 54, 0.9)';
  }
  
  document.body.appendChild(notification);
  
  setTimeout(() => {
    notification.remove();
  }, 3000);
}

function formatDate(dateString) {
  const date = new Date(dateString);
  const now = new Date();
  const diff = now - date;
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  
  if (hours < 1) return 'Just now';
  if (hours < 24) return `${hours} hour${hours > 1 ? 's' : ''} ago`;
  if (days < 7) return `${days} day${days > 1 ? 's' : ''} ago`;
  
  return date.toLocaleDateString();
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Listen for updates from content script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'jobApplied') {
    loadData();
  } else if (message.action === 'autoApplyComplete') {
    document.getElementById('startAutoApply').style.display = 'block';
    document.getElementById('stopAutoApply').style.display = 'none';
    showNotification(`Auto-apply completed! Applied to ${message.count} jobs.`);
    loadData();
  }
});

// Load data on popup open
loadData();