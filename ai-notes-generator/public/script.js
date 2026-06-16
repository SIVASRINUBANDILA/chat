// Application State
let session = null;
let currentTopicId = null;
let pageStyle = 'lined'; // 'lined' | 'graph' | 'sketchpad'

// DOM Helpers
const getUrlParam = (name) => new URLSearchParams(window.location.search).get(name);
const el = (id) => document.getElementById(id);

// 1. Initial Load on Page Startup
async function initWorkspace() {
  const sessionId = getUrlParam('sessionId');
  if (!sessionId) {
    alert('Invalid Session. Returning to home.');
    window.location.href = 'index.html';
    return;
  }

  try {
    const res = await fetch(`/api/sessions/${sessionId}`);
    session = await res.json();
    
    // Update labels
    el('sidebar-doc-title').textContent = session.title;
    
    // Render sidebar topic checklist
    renderTopicsList();
    
    // Auto-select first topic
    if (session.topics && session.topics.length > 0) {
      selectTopic(session.topics[0].id, session.topics[0].name);
    }
  } catch (err) {
    console.error('Workspace load failed:', err);
    alert('Failed to load session details.');
  }
}

// 2. Render Left Sidebar Topics List
function renderTopicsList() {
  const container = el('topics-list');
  if (!session || !session.topics) return;
  
  container.innerHTML = session.topics.map(t => {
    // Check if notes page has been generated for this topic ID
    const isGenerated = session.pages.some(p => p.topicId === t.id);
    const badgeText = isGenerated ? 'Sheet Ready' : 'Pending';
    const badgeClass = isGenerated ? 'done' : 'pending';
    const activeClass = currentTopicId === t.id ? 'active' : '';
    
    return `
      <div class="topic-item ${activeClass}" onclick="selectTopic('${t.id}', '${t.name}')" id="topic-item-${t.id}">
        <div class="topic-name">
          <div style="font-size: 11px; color: #64748b; font-weight: bold; margin-bottom: 2px;">${t.id.toUpperCase()}</div>
          ${t.name}
        </div>
        <span class="status-badge ${badgeClass}" id="badge-${t.id}">${badgeText}</span>
      </div>
    `;
  }).join('');
}

// 3. Update Page Style Class
function updatePageStyle(style) {
  pageStyle = style;
  const page = el('notebook-page-element');
  if (page) {
    page.className = `notebook-page ${style}`;
  }
}

// 4. Select a Topic and Render or Trigger Generation
async function selectTopic(topicId, topicName) {
  currentTopicId = topicId;
  
  // Highlight active sidebar item
  document.querySelectorAll('.topic-item').forEach(item => item.classList.remove('active'));
  const activeItem = el(`topic-item-${topicId}`);
  if (activeItem) activeItem.classList.add('active');
  
  // Look up if page already exists in state
  const existingPage = session.pages.find(p => p.topicId === topicId);
  if (existingPage) {
    renderNotesPage(existingPage.data, topicId);
    return;
  }
  
  // Otherwise, trigger generation
  await generatePageForTopic(topicId, topicName);
}

// 5. Trigger Generation of a Page
async function generatePageForTopic(topicId, topicName) {
  // Show Loading Spinner
  const page = el('notebook-page-element');
  page.innerHTML = `
    <div class="skeleton-notebook" id="loading-spinner">
      <div class="skeleton-spinner"></div>
      <div class="skeleton-text">Writing handwritten sheet for "${topicName}" using AI...</div>
      <div style="font-size:12px;color:rgba(30,58,138,0.5);margin-top:10px;font-family:'Playpen Sans',cursive">Drawing SVG flowcharts and structuring tables...</div>
    </div>
  `;
  
  const badge = el(`badge-${topicId}`);
  if (badge) {
    badge.className = 'status-badge loading';
    badge.textContent = 'Generating';
  }
  
  try {
    const res = await fetch('/api/generate-page', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: session.id,
        topicId,
        topicName
      })
    });
    
    const pageObject = await res.json();
    if (pageObject.error) throw new Error(pageObject.error);
    
    // Save to local state
    const existingIndex = session.pages.findIndex(p => p.topicId === topicId);
    if (existingIndex >= 0) {
      session.pages[existingIndex] = pageObject;
    } else {
      session.pages.push(pageObject);
    }
    
    // Re-render sidebar to show updated status
    renderTopicsList();
    
    // Render the page
    if (currentTopicId === topicId) {
      renderNotesPage(pageObject.data, topicId);
    }
  } catch (err) {
    console.error('Page generation failed:', err);
    page.innerHTML = `
      <div style="color:var(--ink-red);padding:40px;text-align:center;font-family:'Playpen Sans',cursive">
        <h3>⚠️ AI Notes Generation Failed</h3>
        <p style="margin-top:10px;font-size:16px">${err.message}</p>
        <button class="btn-primary" style="margin-top:20px" onclick="regenerateCurrentPage()">Try Again</button>
      </div>
    `;
    if (badge) {
      badge.className = 'status-badge pending';
      badge.textContent = 'Failed';
    }
  }
}

// 6. Force Re-generation of Current Page
async function regenerateCurrentPage() {
  if (!currentTopicId) return;
  const topic = session.topics.find(t => t.id === currentTopicId);
  if (!topic) return;
  
  // Clear from local state
  session.pages = session.pages.filter(p => p.topicId !== currentTopicId);
  await generatePageForTopic(currentTopicId, topic.name);
}

// 7. Render Notes Content inside A4 Notebook Layout HTML
function renderNotesPage(data, topicId) {
  const page = el('notebook-page-element');
  page.className = `notebook-page ${pageStyle}`;
  
  // Find page index for page number
  const pageNum = session.topics.findIndex(t => t.id === topicId) + 1;
  
  // ── Left Column Elements ──
  // Definitions
  let defsHtml = '';
  if (data.definitions && data.definitions.length > 0) {
    defsHtml = `
      <div class="notebook-section">
        <div class="section-handwritten-title">🔑 Core Definitions</div>
        ${data.definitions.map(d => `
          <div class="def-item">
            <span class="def-term">• ${d.term}:</span> ${d.definition}
          </div>
        `).join('')}
      </div>
    `;
  }
  
  // Key Concepts
  let conceptsHtml = '';
  if (data.keyConcepts && data.keyConcepts.length > 0) {
    conceptsHtml = `
      <div class="notebook-section">
        <div class="section-handwritten-title">✍️ Revision Insights</div>
        <ul class="bullet-list">
          ${data.keyConcepts.map(c => `<li>${c}</li>`).join('')}
        </ul>
      </div>
    `;
  }
  
  // Formulas and Conditions
  let formulasHtml = '';
  if (data.formulasAndConditions && data.formulasAndConditions.length > 0) {
    formulasHtml = `
      <div class="notebook-section">
        <div class="section-handwritten-title">📐 Formulas &amp; Rules</div>
        ${data.formulasAndConditions.map(f => `
          <div class="formula-item">
            <div class="formula-name">${f.name}</div>
            <div class="formula-math">${f.formula}</div>
            <div style="font-size: 13px; line-height: 18px; color: var(--ink-black); font-style: italic;">
              ${f.description}
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }
  
  // ── Centered Diagram Element ──
  let svgHtml = '';
  if (data.svgDiagram) {
    svgHtml = `
      <div class="diagram-container">
        <div class="diagram-box">
          ${data.svgDiagram}
        </div>
      </div>
    `;
  }
  
  // Comparison Table
  let tableHtml = '';
  if (data.comparisonTable && data.comparisonTable.headers && data.comparisonTable.headers.length > 0) {
    const t = data.comparisonTable;
    tableHtml = `
      <div class="notebook-section">
        <div class="section-handwritten-title">⚖️ Comparison Matrix</div>
        <div class="handwritten-table-wrapper">
          <table class="handwritten-table">
            <thead>
              <tr>
                ${t.headers.map(h => `<th>${h}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${t.rows.map(row => `
                <tr>
                  ${row.map(cell => `<td>${cell}</td>`).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }
  
  // Exam Tips
  let tipsHtml = '';
  if (data.examTips && data.examTips.length > 0) {
    tipsHtml = `
      <div class="notebook-section">
        <div class="section-handwritten-title">💡 Exam Strategy</div>
        <ul class="bullet-list" style="color: var(--ink-green);">
          ${data.examTips.map(tip => `<li>${tip}</li>`).join('')}
        </ul>
      </div>
    `;
  }
  
  // Quick Revision Post-it
  let revisionHtml = '';
  if (data.quickRevisionBox) {
    revisionHtml = `
      <div class="sticky-note">
        <div class="sticky-note-title">📌 Quick Recall</div>
        <div>${data.quickRevisionBox}</div>
      </div>
    `;
  }
  
  // Assemble full template with centered diagram and two columns below
  page.innerHTML = `
    <!-- Top Ruled Line Margins Header -->
    <div class="notebook-header">
      <div class="notebook-topic-title">${data.title}</div>
      <div class="notebook-page-number">Page ${pageNum}</div>
    </div>
    
    <!-- Centered Concept Diagram -->
    ${svgHtml}
    
    <!-- Notebook A4 Columns Grid -->
    <div class="notebook-grid">
      <!-- Column A (Left) -->
      <div class="notebook-column">
        ${defsHtml}
        ${formulasHtml}
      </div>
      
      <!-- Column B (Right) -->
      <div class="notebook-column">
        ${conceptsHtml}
        ${tableHtml}
        ${tipsHtml}
        ${revisionHtml}
      </div>
    </div>
  `;
}

// 8. Download Notebook as Multi-page PDF
async function downloadAllPages() {
  if (!session) return;
  
  const pendingTopics = session.topics.filter(t => !session.pages.some(p => p.topicId === t.id));
  if (pendingTopics.length > 0) {
    const generateAll = confirm(`⚠️ Warning: You have ${pendingTopics.length} pending revision sheet(s). Generate them first to get a complete notebook. Proceed to download current pages anyway?`);
    if (!generateAll) return;
  }
  
  if (session.pages.length === 0) {
    alert('❌ No notes sheets are generated yet! Please select and generate at least one page.');
    return;
  }
  
  const printWrapper = el('print-pdf-wrapper');
  printWrapper.innerHTML = '';
  printWrapper.style.display = 'block';
  
  // Create Table of Contents Page
  const tocPage = document.createElement('div');
  tocPage.className = `notebook-page ${pageStyle}`;
  tocPage.style.marginBottom = '20px';
  tocPage.innerHTML = `
    <div class="notebook-header" style="justify-content: center; border-bottom: 2px solid var(--ink-red);">
      <div class="notebook-topic-title" style="font-size: 32px; text-transform: uppercase;">📓 Table of Contents</div>
    </div>
    <div style="margin-top: 50px; font-family: 'Playpen Sans', cursive; color: var(--ink-black); line-height: 40px; font-size: 20px;">
      <div style="font-weight: bold; margin-bottom: 20px; font-size: 24px; color: var(--ink-red);">Subject: ${session.title}</div>
      <div style="display: flex; flex-direction: column; gap: 14px; margin-top: 30px;">
        ${session.topics.map((t, idx) => {
          const isGen = session.pages.some(p => p.topicId === t.id);
          const pageIndicator = isGen ? `p. ${idx + 2}` : '<span style="color:var(--ink-red)">Not generated</span>';
          return `
            <div style="display: flex; justify-content: space-between; border-bottom: 1px dashed var(--paper-line); padding-bottom: 4px;">
              <span><strong>Sheet ${idx + 1}:</strong> ${t.name}</span>
              <span>${pageIndicator}</span>
            </div>
          `;
        }).join('')}
      </div>
      <div style="margin-top: 100px; text-align: center; font-size: 15px; color: #64748b; font-style: italic; border-top: 1px dashed var(--paper-line); padding-top: 20px;">
        Notebook compiled automatically by AI Handwritten Notes Generator.
      </div>
    </div>
  `;
  printWrapper.appendChild(tocPage);
  
  // Append all generated pages sorted by topic order
  session.topics.forEach((topic) => {
    const page = session.pages.find(p => p.topicId === topic.id);
    if (page) {
      const pageEl = document.createElement('div');
      pageEl.className = `notebook-page ${pageStyle}`;
      pageEl.style.marginBottom = '20px';
      
      // Render same content as current page
      const data = page.data;
      const pageNum = session.topics.findIndex(t => t.id === topic.id) + 2; // +2 because TOC is Page 1
      
      let defsHtml = data.definitions ? `<div class="notebook-section"><div class="section-handwritten-title">🔑 Core Definitions</div>${data.definitions.map(d => `<div class="def-item"><span class="def-term">• ${d.term}:</span> ${d.definition}</div>`).join('')}</div>` : '';
      let conceptsHtml = data.keyConcepts ? `<div class="notebook-section"><div class="section-handwritten-title">✍️ Revision Insights</div><ul class="bullet-list">${data.keyConcepts.map(c => `<li>${c}</li>`).join('')}</ul></div>` : '';
      let formulasHtml = data.formulasAndConditions ? `<div class="notebook-section"><div class="section-handwritten-title">📐 Formulas &amp; Rules</div>${data.formulasAndConditions.map(f => `<div class="formula-item"><div class="formula-name">${f.name}</div><div class="formula-math">${f.formula}</div><div style="font-size: 13px; line-height: 18px; color: var(--ink-black); font-style: italic;">${f.description}</div></div>`).join('')}</div>` : '';
      let svgHtml = data.svgDiagram ? `<div class="diagram-container"><div class="diagram-box">${data.svgDiagram}</div></div>` : '';
      let tableHtml = (data.comparisonTable && data.comparisonTable.headers) ? `<div class="notebook-section"><div class="section-handwritten-title">⚖️ Comparison Matrix</div><div class="handwritten-table-wrapper"><table class="handwritten-table"><thead><tr>${data.comparisonTable.headers.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${data.comparisonTable.rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>` : '';
      let tipsHtml = data.examTips ? `<div class="notebook-section"><div class="section-handwritten-title">💡 Exam Strategy</div><ul class="bullet-list" style="color: var(--ink-green);">${data.examTips.map(tip => `<li>${tip}</li>`).join('')}</ul></div>` : '';
      let revisionHtml = data.quickRevisionBox ? `<div class="sticky-note"><div class="sticky-note-title">📌 Quick Recall</div><div>${data.quickRevisionBox}</div></div>` : '';
      
      pageEl.innerHTML = `
        <div class="notebook-header">
          <div class="notebook-topic-title">${data.title}</div>
          <div class="notebook-page-number">Page ${pageNum}</div>
        </div>
        ${svgHtml}
        <div class="notebook-grid">
          <div class="notebook-column">${defsHtml}${formulasHtml}</div>
          <div class="notebook-column">${conceptsHtml}${tableHtml}${tipsHtml}${revisionHtml}</div>
        </div>
      `;
      printWrapper.appendChild(pageEl);
    }
  });

  // PDF Download Config
  const opt = {
    margin:       [10, 10, 10, 10], // top, left, bottom, right in mm
    filename:     `revision-notebook-${session.title.toLowerCase().replace(/\s+/g, '-')}.pdf`,
    image:        { type: 'jpeg', quality: 0.98 },
    html2canvas:  { scale: 2, useCORS: true, logging: false },
    jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' }
  };

  // Run html2pdf
  try {
    showToast('📥 Generating PDF compilation...');
    await html2pdf().set(opt).from(printWrapper).save();
    showToast('✅ Download completed!');
  } catch (err) {
    console.error('PDF compile failed:', err);
    alert('PDF Export failed: ' + err.message);
  } finally {
    printWrapper.style.display = 'none';
    printWrapper.innerHTML = '';
  }
}

// Quick message notification helper
function showToast(msg) {
  let toast = document.getElementById('toast-notification');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast-notification';
    toast.style.cssText = `
      position: fixed;
      bottom: 20px;
      right: 20px;
      background: linear-gradient(135deg, var(--accent-purple), var(--accent-pink));
      color: white;
      padding: 12px 24px;
      border-radius: 8px;
      z-index: 99999;
      font-size: 14px;
      font-weight: 600;
      box-shadow: 0 4px 15px rgba(0,0,0,0.3);
      font-family: sans-serif;
      transition: all 0.3s ease;
    `;
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.style.opacity = 1;
  setTimeout(() => {
    toast.style.opacity = 0;
  }, 4000);
}

// Start Application On Load
window.onload = initWorkspace;
