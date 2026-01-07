// Content script for LinkedIn job automation
let isAutoApplying = false;
let appliedCount = 0;
let maxApplications = 10;
let currentFilters = {};

// Listen for messages from popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'startAutoApply') {
    startAutoApply(message.filters);
  } else if (message.action === 'stopAutoApply') {
    stopAutoApply();
  }
});

// Start auto-apply process
async function startAutoApply(filters) {
  isAutoApplying = true;
  appliedCount = 0;
  currentFilters = filters;
  maxApplications = filters.maxApplications || 10;
  
  console.log('Starting auto-apply with filters:', filters);
  
  try {
    await processJobListings();
  } catch (error) {
    console.error('Auto-apply error:', error);
    isAutoApplying = false;
  }
}

// Stop auto-apply process
function stopAutoApply() {
  isAutoApplying = false;
  console.log('Auto-apply stopped');
}

// Process job listings on current page
async function processJobListings() {
  const settings = await getSettings();
  
  // Get all job cards on the page
  const jobCards = document.querySelectorAll('.jobs-search-results__list-item, .job-card-container');
  
  console.log(`Found ${jobCards.length} job cards`);
  
  for (let i = 0; i < jobCards.length && isAutoApplying && appliedCount < maxApplications; i++) {
    const jobCard = jobCards[i];
    
    try {
      // Click on job card to load details
      jobCard.click();
      await sleep(2000);
      
      // Extract job details
      const jobDetails = await extractJobDetails(settings.useOCR);
      
      if (!jobDetails) continue;
      
      // Check if job matches filters
      if (!matchesFilters(jobDetails, currentFilters)) {
        console.log('Job does not match filters, skipping...');
        continue;
      }
      
      // Check if already applied
      if (await hasAlreadyApplied(jobDetails)) {
        console.log('Already applied to this job, skipping...');
        continue;
      }
      
      // Check for Easy Apply button
      const easyApplyButton = document.querySelector('button[aria-label*="Easy Apply"], .jobs-apply-button');
      
      if (!easyApplyButton) {
        if (settings.easyApplyOnly) {
          console.log('No Easy Apply button found, skipping...');
          continue;
        }
      }
      
      // Apply to job
      if (easyApplyButton) {
        await applyToJob(jobDetails, easyApplyButton, settings);
        appliedCount++;
        
        // Wait between applications
        await sleep(settings.applyDelay * 1000);
      }
      
    } catch (error) {
      console.error('Error processing job:', error);
    }
  }
  
  // Notify completion
  chrome.runtime.sendMessage({
    action: 'autoApplyComplete',
    count: appliedCount
  });
  
  isAutoApplying = false;
}

// Extract job details from the page
async function extractJobDetails(useOCR = false) {
  try {
    const jobTitle = document.querySelector('.job-details-jobs-unified-top-card__job-title, .jobs-unified-top-card__job-title')?.textContent?.trim();
    const company = document.querySelector('.job-details-jobs-unified-top-card__company-name, .jobs-unified-top-card__company-name')?.textContent?.trim();
    const location = document.querySelector('.job-details-jobs-unified-top-card__bullet, .jobs-unified-top-card__bullet')?.textContent?.trim();
    const description = document.querySelector('.jobs-description-content__text, .jobs-box__html-content')?.textContent?.trim();
    
    if (!jobTitle || !company) {
      return null;
    }
    
    const jobDetails = {
      title: jobTitle,
      company: company,
      location: location || 'Not specified',
      description: description || '',
      url: window.location.href,
      extractedDate: new Date().toISOString()
    };
    
    // Use OCR if enabled (for images in job postings)
    if (useOCR) {
      await extractWithOCR(jobDetails);
    }
    
    return jobDetails;
    
  } catch (error) {
    console.error('Error extracting job details:', error);
    return null;
  }
}

// Extract additional details using OCR (Tesseract.js)
async function extractWithOCR(jobDetails) {
  try {
    // Find images in job description
    const images = document.querySelectorAll('.jobs-description img, .jobs-box__html-content img');
    
    if (images.length === 0) return;
    
    // For demonstration - in real implementation, you would load Tesseract.js
    console.log('OCR extraction would be performed here on', images.length, 'images');
    
    // Example implementation (requires Tesseract.js CDN):
    /*
    for (const img of images) {
      const result = await Tesseract.recognize(img.src, 'eng');
      jobDetails.ocrText = (jobDetails.ocrText || '') + '\n' + result.data.text;
    }
    */
    
  } catch (error) {
    console.error('OCR extraction error:', error);
  }
}

// Check if job matches filters
function matchesFilters(jobDetails, filters) {
  // Check keywords
  if (filters.keywords) {
    const keywords = filters.keywords.toLowerCase().split(',').map(k => k.trim());
    const searchText = `${jobDetails.title} ${jobDetails.description}`.toLowerCase();
    
    const hasKeyword = keywords.some(keyword => searchText.includes(keyword));
    if (!hasKeyword) return false;
  }
  
  // Check location
  if (filters.location) {
    const locations = filters.location.toLowerCase().split(',').map(l => l.trim());
    const jobLocation = jobDetails.location.toLowerCase();
    
    const matchesLocation = locations.some(location => 
      jobLocation.includes(location) || location === 'remote' && jobLocation.includes('remote')
    );
    
    if (!matchesLocation) return false;
  }
  
  // Check experience level (would need to parse from description)
  if (filters.experienceLevel && filters.experienceLevel !== 'all') {
    const description = jobDetails.description.toLowerCase();
    const level = filters.experienceLevel.toLowerCase();
    
    if (level === 'entry' && !description.includes('entry') && !description.includes('junior')) {
      // Skip if looking for entry level but not mentioned
    }
  }
  
  return true;
}

// Check if already applied to this job
async function hasAlreadyApplied(jobDetails) {
  const data = await chrome.storage.local.get(['appliedJobs']);
  const appliedJobs = data.appliedJobs || [];
  
  return appliedJobs.some(job => 
    job.title === jobDetails.title && 
    job.company === jobDetails.company
  );
}

// Apply to job
async function applyToJob(jobDetails, applyButton, settings) {
  try {
    console.log('Applying to:', jobDetails.title, 'at', jobDetails.company);
    
    // Click Easy Apply button
    applyButton.click();
    await sleep(2000);
    
    // Handle multi-step Easy Apply form
    let continueButton = document.querySelector('button[aria-label="Continue to next step"], button[aria-label="Review"]');
    let submitButton = document.querySelector('button[aria-label="Submit application"]');
    
    // Fill out form steps
    let attempts = 0;
    while (continueButton && attempts < 5) {
      // Auto-fill fields if possible
      await autoFillForm(settings);
      
      continueButton.click();
      await sleep(2000);
      
      continueButton = document.querySelector('button[aria-label="Continue to next step"], button[aria-label="Review"]');
      submitButton = document.querySelector('button[aria-label="Submit application"]');
      attempts++;
    }
    
    // Submit application
    if (submitButton) {
      submitButton.click();
      await sleep(2000);
      
      // Save to applied jobs
      await saveAppliedJob(jobDetails, 'applied');
      
      console.log('Successfully applied to:', jobDetails.title);
      
      // Close modal
      const closeButton = document.querySelector('button[aria-label="Dismiss"]');
      if (closeButton) closeButton.click();
      
    } else {
      console.log('Could not find submit button, marking as pending');
      await saveAppliedJob(jobDetails, 'pending');
    }
    
  } catch (error) {
    console.error('Error applying to job:', error);
    await saveAppliedJob(jobDetails, 'error');
  }
}

// Auto-fill form fields
async function autoFillForm(settings) {
  try {
    // Fill phone number
    const phoneInput = document.querySelector('input[type="tel"], input[id*="phone"]');
    if (phoneInput && !phoneInput.value) {
      phoneInput.value = settings.phone || '';
      phoneInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
    
    // Fill cover letter
    const coverLetterInput = document.querySelector('textarea[id*="cover"], textarea[name*="cover"]');
    if (coverLetterInput && !coverLetterInput.value && settings.coverLetter) {
      coverLetterInput.value = settings.coverLetter;
      coverLetterInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
    
    // Handle resume upload if needed
    // Note: File uploads are tricky in browser extensions
    
  } catch (error) {
    console.error('Error auto-filling form:', error);
  }
}

// Save applied job to storage
async function saveAppliedJob(jobDetails, status) {
  const data = await chrome.storage.local.get(['appliedJobs']);
  const appliedJobs = data.appliedJobs || [];
  
  appliedJobs.push({
    ...jobDetails,
    status: status,
    appliedDate: new Date().toISOString()
  });
  
  await chrome.storage.local.set({ appliedJobs });
  
  // Notify popup
  chrome.runtime.sendMessage({
    action: 'jobApplied',
    job: jobDetails
  });
}

// Get settings from storage
async function getSettings() {
  const data = await chrome.storage.local.get(['settings']);
  return data.settings || {
    applyDelay: 3,
    easyApplyOnly: true,
    useOCR: false,
    coverLetter: '',
    resumeUrl: ''
  };
}

// Helper sleep function
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Add visual indicator when extension is active
function addVisualIndicator() {
  if (document.getElementById('auto-apply-indicator')) return;
  
  const indicator = document.createElement('div');
  indicator.id = 'auto-apply-indicator';
  indicator.innerHTML = `
    <div style="
      position: fixed;
      top: 20px;
      right: 20px;
      background: linear-gradient(45deg, #667eea, #764ba2);
      color: white;
      padding: 15px 20px;
      border-radius: 10px;
      box-shadow: 0 5px 20px rgba(0,0,0,0.3);
      z-index: 999999;
      font-family: sans-serif;
      font-size: 14px;
      animation: slideIn 0.3s ease-out;
    ">
      <strong>🚀 Auto-Apply Active</strong><br>
      <small>Applied: <span id="apply-count">0</span></small>
    </div>
  `;
  
  document.body.appendChild(indicator);
}

// Update visual indicator
function updateIndicator(count) {
  const countElement = document.getElementById('apply-count');
  if (countElement) {
    countElement.textContent = count;
  }
}

// Remove visual indicator
function removeIndicator() {
  const indicator = document.getElementById('auto-apply-indicator');
  if (indicator) {
    indicator.remove();
  }
}

console.log('LinkedIn Job Auto Apply extension loaded');