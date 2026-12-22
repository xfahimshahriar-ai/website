/* ============================================================
   ADMIN CONSOLE — Firebase Firestore + Google Sign-In
   Includes direct WebP image upload (Cloudinary / Firebase Storage)
   and PDF/Resources management.
   ============================================================ */

import {
  initFirebase,
  subscribeAuth,
  signInAdminWithGoogle,
  signOutAdmin,
  checkIsAdminUser,
  fetchAdminCollection,
  createContentDoc,
  updateContentDoc,
  updateInquiryStatus,
  deleteContentDoc,
  getMediaSettings,
  saveMediaSettings,
  uploadImageAsset,
  seedInitialDatabase,
  parseFirestoreErrorMessage
} from './firebase-db.js';

const TABLE_SCHEMAS = {
  resources: {
    label: 'PDFs & Resources',
    editable: true,
    columns: ['title', 'category', 'fileType', 'fileSize', 'published'],
    fields: [
      { name: 'title', label: 'Resource Title', type: 'text', required: true, maxLength: 200 },
      { name: 'category', label: 'Category', type: 'text', default: 'BDS Notes', maxLength: 60, hint: 'e.g. BDS Notes, Admission Guide, Question Bank, Slides' },
      { name: 'subject', label: 'Subject / Course', type: 'text', maxLength: 100, hint: 'e.g. Head & Neck Anatomy, Biology' },
      { name: 'fileType', label: 'Type', type: 'select', options: ['PDF', 'Slides', 'Guide', 'Drive', 'Question Bank', 'Sheet'], default: 'PDF' },
      { name: 'fileSize', label: 'Size / Format Label', type: 'text', maxLength: 40, hint: 'e.g. 4.2 MB, 120 Pages, Web App' },
      { name: 'fileUrl', label: 'PDF / Resource Link (https://)', type: 'url', required: true, maxLength: 1000, hint: 'Direct PDF link, Google Drive share link, or Cloudinary PDF URL' },
      { name: 'description', label: 'Short Description', type: 'textarea', maxLength: 1200 },
      { name: 'sortOrder', label: 'Sort Order', type: 'number', default: 1 },
      { name: 'published', label: 'Published (visible to students)', type: 'checkbox', default: true }
    ]
  },
  gallery_photos: {
    label: 'Gallery Photos',
    editable: true,
    columns: ['imageUrl', 'caption', 'category', 'published'],
    fields: [
      { name: 'imageUrl', label: 'Photo', type: 'image', folder: 'gallery', required: true, maxLength: 1000 },
      { name: 'caption', label: 'Caption', type: 'text', maxLength: 300 },
      { name: 'category', label: 'Category', type: 'text', default: 'CMC', maxLength: 60, hint: 'e.g. CMC, Campus, Events, Travel' },
      { name: 'sortOrder', label: 'Sort Order', type: 'number', default: 1 },
      { name: 'published', label: 'Published', type: 'checkbox', default: true }
    ]
  },
  projects: {
    label: 'Projects',
    editable: true,
    columns: ['title', 'category', 'published'],
    fields: [
      { name: 'title', label: 'Project Title', type: 'text', required: true, maxLength: 160 },
      { name: 'category', label: 'Category', type: 'text', default: 'Education', maxLength: 60 },
      { name: 'description', label: 'Summary', type: 'textarea', required: true, maxLength: 800 },
      { name: 'details', label: 'Detailed Notes & Impact', type: 'textarea', maxLength: 2000 },
      { name: 'imageUrl', label: 'Cover Image (optional)', type: 'image', folder: 'projects', maxLength: 1000 },
      { name: 'link', label: 'Project URL', type: 'url', default: '#', maxLength: 1000 },
      { name: 'sortOrder', label: 'Sort Order', type: 'number', default: 1 },
      { name: 'published', label: 'Published', type: 'checkbox', default: true }
    ]
  },
  blog_posts: {
    label: 'Blog & Notes',
    editable: true,
    columns: ['title', 'category', 'date', 'published'],
    fields: [
      { name: 'title', label: 'Article Title', type: 'text', required: true, maxLength: 220 },
      { name: 'category', label: 'Category', type: 'text', default: 'Dentistry', maxLength: 60 },
      { name: 'imageUrl', label: 'Cover Image (optional)', type: 'image', folder: 'blog', maxLength: 1000 },
      { name: 'date', label: 'Date', type: 'date' },
      { name: 'readTime', label: 'Read Time', type: 'text', default: '4 min', maxLength: 24 },
      { name: 'summary', label: 'Summary', type: 'textarea', required: true, maxLength: 800 },
      { name: 'content', label: 'Full Content', type: 'textarea', maxLength: 15000 },
      { name: 'link', label: 'External Link (optional)', type: 'url', maxLength: 1000 },
      { name: 'sortOrder', label: 'Sort Order', type: 'number', default: 1 },
      { name: 'published', label: 'Published', type: 'checkbox', default: true }
    ]
  },
  services: {
    label: 'Services',
    editable: true,
    columns: ['title', 'category', 'price', 'published'],
    fields: [
      { name: 'title', label: 'Service Title', type: 'text', required: true, maxLength: 160 },
      { name: 'category', label: 'Category', type: 'text', default: 'Mentorship', maxLength: 60 },
      { name: 'price', label: 'Fee / Price', type: 'text', default: '1,000 BDT', maxLength: 60 },
      { name: 'description', label: 'Description', type: 'textarea', required: true, maxLength: 1000 },
      { name: 'sortOrder', label: 'Sort Order', type: 'number', default: 1 },
      { name: 'published', label: 'Published', type: 'checkbox', default: true }
    ]
  },
  achievements: {
    label: 'Achievements',
    editable: true,
    columns: ['title', 'year', 'published'],
    fields: [
      { name: 'title', label: 'Achievement Title', type: 'text', required: true, maxLength: 160 },
      { name: 'year', label: 'Year', type: 'text', default: '2026', maxLength: 20 },
      { name: 'description', label: 'Description', type: 'textarea', required: true, maxLength: 800 },
      { name: 'sortOrder', label: 'Sort Order', type: 'number', default: 1 },
      { name: 'published', label: 'Published', type: 'checkbox', default: true }
    ]
  },
  testimonials: {
    label: 'Testimonials',
    editable: true,
    columns: ['name', 'role', 'about', 'published'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true, maxLength: 120 },
      { name: 'role', label: 'Role / Relation', type: 'text', maxLength: 100 },
      { name: 'about', label: 'Context', type: 'text', maxLength: 100 },
      { name: 'feedback', label: 'Quote / Feedback', type: 'textarea', required: true, maxLength: 2000 },
      { name: 'imageUrl', label: 'Avatar (optional)', type: 'image', folder: 'avatars', maxLength: 1000 },
      { name: 'link', label: 'Profile URL (optional)', type: 'url', maxLength: 1000 },
      { name: 'sortOrder', label: 'Sort Order', type: 'number', default: 1 },
      { name: 'published', label: 'Published', type: 'checkbox', default: true }
    ]
  },
  cvs: {
    label: 'CV Documents',
    editable: true,
    columns: ['title', 'category', 'published'],
    fields: [
      { name: 'title', label: 'CV Title', type: 'text', required: true, maxLength: 160 },
      { name: 'category', label: 'Category', type: 'text', default: 'Academic', maxLength: 60 },
      { name: 'downloadUrl', label: 'PDF / Drive Download Link (https://)', type: 'url', required: true, maxLength: 1000 },
      { name: 'accessNote', label: 'Access Note', type: 'text', maxLength: 240, hint: 'e.g. Updated October 2026 or Request restricted link via email' },
      { name: 'sortOrder', label: 'Sort Order', type: 'number', default: 1 },
      { name: 'published', label: 'Published', type: 'checkbox', default: true }
    ]
  },
  messages: {
    label: 'Messages',
    editable: false,
    columns: ['name', 'email', 'subject', 'status', 'createdAt'],
    statuses: ['new', 'read', 'archived']
  },
  bookings: {
    label: 'Bookings',
    editable: false,
    columns: ['name', 'mobile', 'serviceTitle', 'paymentGateway', 'status', 'createdAt'],
    statuses: ['pending', 'confirmed', 'completed']
  }
};

let currentSection = 'resources';
let currentRows = [];
let editingId = null;

function esc(val) {
  return String(val ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

function safeUrl(val) {
  const s = String(val ?? '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
}

function fmtDate(val) {
  if (!val) return '—';
  const d = val?.toDate ? val.toDate() : new Date(val);
  if (isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function prettyLabel(key) {
  const map = {
    title: 'Title', category: 'Category', fileType: 'Type', fileSize: 'Size',
    published: 'Status', imageUrl: 'Preview', caption: 'Caption', date: 'Date',
    price: 'Fee', year: 'Year', name: 'Name', role: 'Role', about: 'Context',
    email: 'Email', subject: 'Subject', status: 'Status', createdAt: 'Received',
    mobile: 'Phone', serviceTitle: 'Service', paymentGateway: 'Gateway',
    paymentNumber: 'Sender No.', trxId: 'TrxID', location: 'Location',
    notes: 'Notes', amount: 'Amount', message: 'Message'
  };
  return map[key] || key;
}

function showToast(msg) {
  const el = document.getElementById('adminToast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 3000);
}

/* ---- THEME ---- */
function initTheme() {
  const saved = localStorage.getItem('fahim-theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);
  const btn = document.getElementById('adminThemeBtn');
  if (btn) btn.textContent = saved === 'dark' ? '☀' : '☾';
  btn?.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('fahim-theme', next);
    btn.textContent = next === 'dark' ? '☀' : '☾';
  });
}

/* ---- KPI COUNTS ---- */
async function refreshKpis() {
  const pairs = [
    ['resources', 'kpiResources'],
    ['gallery_photos', 'kpiGallery'],
    ['projects', 'kpiProjects'],
    ['messages', 'kpiMessages'],
    ['bookings', 'kpiBookings']
  ];
  await Promise.all(pairs.map(async ([col, elId]) => {
    try {
      const rows = await fetchAdminCollection(col, 200);
      const el = document.getElementById(elId);
      if (el) el.textContent = String(rows.length);
    } catch {}
  }));
}

/* ---- SECTION LOADING ---- */
async function openSection(section) {
  currentSection = section;
  document.querySelectorAll('.sidebar-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.section === section);
  });
  document.getElementById('adminSidebar')?.classList.remove('open');

  const panelHeader = document.getElementById('panelHeader');
  const tableView = document.getElementById('tableView');
  const settingsView = document.getElementById('settingsView');

  if (section === 'settings') {
    panelHeader.hidden = true;
    tableView.hidden = true;
    settingsView.hidden = false;
    await loadMediaSettingsForm();
    return;
  }

  panelHeader.hidden = false;
  tableView.hidden = false;
  settingsView.hidden = true;

  const schema = TABLE_SCHEMAS[section];
  document.getElementById('panelTitle').textContent = schema.label;
  document.getElementById('adminAddBtn').style.display = schema.editable ? 'inline-flex' : 'none';
  document.getElementById('adminSearchInput').value = '';
  tableView.innerHTML = '<div class="table-empty">Loading from Firestore...</div>';

  try {
    currentRows = await fetchAdminCollection(section, 200);
    document.getElementById('panelMeta').textContent = `${currentRows.length} ${currentRows.length === 1 ? 'item' : 'items'}`;
    renderTable(currentRows, schema);
  } catch (err) {
    tableView.innerHTML = `<div class="table-empty"><span style="color:var(--danger);">${esc(parseFirestoreErrorMessage(err))}</span></div>`;
  }
}

function renderTable(rows, schema) {
  const wrap = document.getElementById('tableView');
  if (!rows.length) {
    wrap.innerHTML = `
      <div class="table-empty">
        <p>No items in ${esc(schema.label)} yet.</p>
        ${schema.editable ? '<button type="button" class="btn btn-primary btn-sm" id="emptyAddBtn">+ Add First Item</button>' : ''}
      </div>
    `;
    document.getElementById('emptyAddBtn')?.addEventListener('click', () => openEditor(null));
    return;
  }

  const head = schema.columns.map((c) => `<th>${esc(prettyLabel(c))}</th>`).join('') + '<th>Actions</th>';
  const body = rows.map((row) => {
    const cells = schema.columns.map((col) => {
      const val = row[col];
      if (col === 'imageUrl') {
        const imgUrl = safeUrl(val);
        return `<td>${imgUrl ? `<img class="table-thumb" src="${esc(imgUrl)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />` : '—'}</td>`;
      }
      if (col === 'published') {
        return `<td><span class="${val !== false ? 'status-text-pub' : 'status-text-draft'}">${val !== false ? 'Published' : 'Draft'}</span></td>`;
      }
      if (col === 'createdAt') {
        return `<td class="tabular-nums">${esc(fmtDate(val))}</td>`;
      }
      return `<td title="${esc(val)}">${esc(val || '—')}</td>`;
    }).join('');

    const actionBtns = schema.editable
      ? `<button type="button" class="btn btn-secondary btn-sm" data-edit="${esc(row.id)}">Edit</button>`
      : `<button type="button" class="btn btn-secondary btn-sm" data-view="${esc(row.id)}">View</button>`;

    return `<tr>${cells}<td><div class="row-actions">${actionBtns}<button type="button" class="btn btn-danger btn-sm" data-delete="${esc(row.id)}">Delete</button></div></td></tr>`;
  }).join('');

  wrap.innerHTML = `<table class="admin-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;

  wrap.querySelectorAll('[data-edit]').forEach((b) => {
    b.addEventListener('click', () => {
      const row = currentRows.find((r) => r.id === b.dataset.edit);
      if (row) openEditor(row);
    });
  });
  wrap.querySelectorAll('[data-view]').forEach((b) => {
    b.addEventListener('click', () => {
      const row = currentRows.find((r) => r.id === b.dataset.view);
      if (row) openInquiryDetail(row, schema);
    });
  });
  wrap.querySelectorAll('[data-delete]').forEach((b) => {
    b.addEventListener('click', () => handleDelete(b.dataset.delete));
  });
}

/* ---- MODAL: ADD / EDIT WITH DIRECT IMAGE UPLOAD ---- */
function openEditor(row) {
  editingId = row ? row.id : null;
  const schema = TABLE_SCHEMAS[currentSection];
  document.getElementById('editorModalTitle').textContent = row
    ? `Edit — ${schema.label}`
    : `Add New — ${schema.label}`;
  document.getElementById('editorFooter').hidden = false;
  document.getElementById('editorError').hidden = true;

  const fieldsEl = document.getElementById('editorFields');
  fieldsEl.innerHTML = schema.fields.map((f) => {
    const val = row ? (row[f.name] ?? '') : (f.default ?? '');
    if (f.type === 'checkbox') {
      const checked = val !== false && val !== 'false';
      return `<div class="checkbox-row"><input type="checkbox" id="f_${f.name}" ${checked ? 'checked' : ''} /><label for="f_${f.name}">${esc(f.label)}</label></div>`;
    }
    if (f.type === 'select') {
      const opts = f.options.map((o) => `<option value="${esc(o)}"${o === val ? ' selected' : ''}>${esc(o)}</option>`).join('');
      return `<div class="form-field"><label for="f_${f.name}">${esc(f.label)}</label><select id="f_${f.name}">${opts}</select></div>`;
    }
    if (f.type === 'textarea') {
      return `<div class="form-field"><label for="f_${f.name}">${esc(f.label)}${f.required ? ' *' : ''}</label><textarea id="f_${f.name}" maxlength="${f.maxLength || 2000}">${esc(val)}</textarea>${f.hint ? `<span class="field-hint">${esc(f.hint)}</span>` : ''}</div>`;
    }
    if (f.type === 'image') {
      return `
        <div class="form-field">
          <label for="f_${f.name}">${esc(f.label)}${f.required ? ' *' : ''}</label>
          <div class="upload-box">
            <img id="preview_${f.name}" class="upload-preview" src="${esc(safeUrl(val))}" alt="Preview" referrerpolicy="no-referrer" ${safeUrl(val) ? '' : 'hidden'} />
            <div class="upload-row">
              <input type="file" id="file_${f.name}" accept="image/*" style="max-width:260px;" />
              <span class="upload-status" id="ustatus_${f.name}">Auto-converts to WebP before upload</span>
            </div>
          </div>
          <input type="url" id="f_${f.name}" value="${esc(val)}" maxlength="${f.maxLength || 1000}" placeholder="https://... (uploaded URL appears here automatically)" />
        </div>
      `;
    }
    return `
      <div class="form-field">
        <label for="f_${f.name}">${esc(f.label)}${f.required ? ' *' : ''}</label>
        <input type="${f.type === 'number' ? 'number' : (f.type === 'date' ? 'date' : 'text')}" id="f_${f.name}" value="${esc(val)}" maxlength="${f.maxLength || 1000}" />
        ${f.hint ? `<span class="field-hint">${esc(f.hint)}</span>` : ''}
      </div>
    `;
  }).join('');

  // Bind direct image uploaders
  schema.fields.filter((f) => f.type === 'image').forEach((f) => {
    const fileInput = document.getElementById(`file_${f.name}`);
    const urlInput = document.getElementById(`f_${f.name}`);
    const preview = document.getElementById(`preview_${f.name}`);
    const status = document.getElementById(`ustatus_${f.name}`);

    urlInput?.addEventListener('input', () => {
      const u = urlInput.value.trim();
      if (/^https?:\/\//i.test(u)) {
        preview.src = u;
        preview.hidden = false;
      } else {
        preview.hidden = true;
      }
    });

    fileInput?.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      status.textContent = 'Compressing to WebP & uploading...';
      status.style.color = 'var(--text-muted)';
      try {
        const res = await uploadImageAsset(file, f.folder || 'gallery');
        urlInput.value = res.url;
        preview.src = res.url;
        preview.hidden = false;
        const savedKb = Math.round(res.compressedBytes / 1024);
        status.textContent = `Uploaded via ${res.provider} (${savedKb} KB WebP)`;
        status.style.color = 'var(--success)';
      } catch (err) {
        status.textContent = err.message || 'Upload failed.';
        status.style.color = 'var(--danger)';
      }
    });
  });

  document.getElementById('editorModal').classList.add('open');
  document.getElementById('editorModal').setAttribute('aria-hidden', 'false');
}

function openInquiryDetail(row, schema) {
  document.getElementById('editorModalTitle').textContent = `${schema.label} Detail`;
  document.getElementById('editorFooter').hidden = true;
  document.getElementById('editorError').hidden = true;

  const fieldsEl = document.getElementById('editorFields');
  const keys = Object.keys(row).filter((k) => k !== 'id');
  const rowsHtml = keys.map((k) => (
    `<div class="detail-row"><span class="detail-label">${esc(prettyLabel(k))}</span><span class="detail-val">${esc(k === 'createdAt' ? fmtDate(row[k]) : row[k])}</span></div>`
  )).join('');

  const statusOpts = (schema.statuses || []).map((s) => (
    `<option value="${esc(s)}"${row.status === s ? ' selected' : ''}>${esc(s)}</option>`
  )).join('');

  fieldsEl.innerHTML = `
    <div class="detail-list">${rowsHtml}</div>
    <div class="form-field" style="margin-top:8px;">
      <label for="inquiryStatusSelect">Update Status</label>
      <div style="display:flex;gap:10px;">
        <select id="inquiryStatusSelect">${statusOpts}</select>
        <button type="button" class="btn btn-primary btn-sm" id="updateStatusBtn">Save Status</button>
      </div>
    </div>
  `;

  document.getElementById('updateStatusBtn')?.addEventListener('click', async () => {
    const newStatus = document.getElementById('inquiryStatusSelect').value;
    try {
      await updateInquiryStatus(currentSection, row.id, newStatus);
      showToast('Status updated');
      closeEditor();
      await openSection(currentSection);
    } catch (err) {
      const errEl = document.getElementById('editorError');
      errEl.textContent = parseFirestoreErrorMessage(err);
      errEl.hidden = false;
    }
  });

  document.getElementById('editorModal').classList.add('open');
  document.getElementById('editorModal').setAttribute('aria-hidden', 'false');
}

function closeEditor() {
  document.getElementById('editorModal')?.classList.remove('open');
  document.getElementById('editorModal')?.setAttribute('aria-hidden', 'true');
  editingId = null;
}

async function handleEditorSubmit(e) {
  e.preventDefault();
  const schema = TABLE_SCHEMAS[currentSection];
  if (!schema || !schema.editable) return;

  const btn = document.getElementById('editorSaveBtn');
  const errEl = document.getElementById('editorError');
  errEl.hidden = true;
  btn.disabled = true;
  btn.textContent = 'Saving...';

  const payload = {};
  for (const f of schema.fields) {
    const el = document.getElementById(`f_${f.name}`);
    if (!el) continue;
    if (f.type === 'checkbox') payload[f.name] = el.checked;
    else if (f.type === 'number') payload[f.name] = Number(el.value || 1);
    else payload[f.name] = el.value.trim();
  }

  try {
    if (editingId) {
      await updateContentDoc(currentSection, editingId, payload);
      showToast('Updated in Firestore');
    } else {
      await createContentDoc(currentSection, payload);
      showToast('Saved to Firestore');
    }
    closeEditor();
    await openSection(currentSection);
    refreshKpis();
  } catch (err) {
    errEl.textContent = parseFirestoreErrorMessage(err);
    errEl.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save to Firestore';
  }
}

async function handleDelete(id) {
  try {
    await deleteContentDoc(currentSection, id);
    showToast('Deleted');
    await openSection(currentSection);
    refreshKpis();
  } catch (err) {
    showToast(parseFirestoreErrorMessage(err));
  }
}

/* ---- MEDIA UPLOAD SETTINGS ---- */
async function loadMediaSettingsForm() {
  const s = await getMediaSettings();
  const providerEl = document.getElementById('uploadProvider');
  providerEl.value = s.uploadProvider;
  document.getElementById('cloudinaryCloudName').value = s.cloudinaryCloudName || 'ltd7gw9d';
  document.getElementById('cloudinaryUploadPreset').value = s.cloudinaryUploadPreset || '';
  syncProviderUi(s.uploadProvider);
}

function syncProviderUi(val) {
  document.getElementById('cloudinaryFields').hidden = val !== 'cloudinary';
  document.getElementById('firebaseStorageNote').hidden = val !== 'firebase_storage';
}

async function handleSaveMediaSettings(e) {
  e.preventDefault();
  const statusEl = document.getElementById('settingsStatus');
  const btn = document.getElementById('saveSettingsBtn');
  btn.disabled = true;
  statusEl.hidden = true;
  try {
    await saveMediaSettings({
      uploadProvider: document.getElementById('uploadProvider').value,
      cloudinaryCloudName: document.getElementById('cloudinaryCloudName').value.trim(),
      cloudinaryUploadPreset: document.getElementById('cloudinaryUploadPreset').value.trim()
    });
    statusEl.className = 'inline-alert success';
    statusEl.textContent = 'Media upload settings saved to Firestore.';
    statusEl.hidden = false;
  } catch (err) {
    statusEl.className = 'inline-alert error';
    statusEl.textContent = parseFirestoreErrorMessage(err);
    statusEl.hidden = false;
  } finally {
    btn.disabled = false;
  }
}

/* ---- AUTH GATE ---- */
function showLogin(errorMsg = '') {
  document.getElementById('loginScreen').hidden = false;
  document.getElementById('adminDashboard').hidden = true;
  document.getElementById('loginLoading').hidden = true;
  const errEl = document.getElementById('loginError');
  if (errorMsg) {
    errEl.textContent = errorMsg;
    errEl.hidden = false;
  } else {
    errEl.hidden = true;
  }
}

function showDashboard(user) {
  document.getElementById('loginScreen').hidden = true;
  document.getElementById('adminDashboard').hidden = false;
  document.getElementById('adminUserEmail').textContent = user.email || '';
  refreshKpis();
  openSection(currentSection);
}

/* ---- BOOT ---- */
document.addEventListener('DOMContentLoaded', async () => {
  initTheme();
  document.getElementById('loginLoading').hidden = false;

  try {
    await initFirebase();
  } catch (err) {
    showLogin('Could not initialize Firebase: ' + err.message);
    return;
  }

  subscribeAuth(async (user) => {
    document.getElementById('loginLoading').hidden = true;
    if (!user) {
      showLogin();
      return;
    }
    const allowed = await checkIsAdminUser(user);
    if (!allowed) {
      await signOutAdmin();
      showLogin('Access denied. This account is not authorized.');
      return;
    }
    showDashboard(user);
  });

  document.getElementById('googleSignInBtn')?.addEventListener('click', async () => {
    document.getElementById('loginError').hidden = true;
    try {
      await signInAdminWithGoogle();
    } catch (err) {
      showLogin(err.message || 'Google Sign-In failed.');
    }
  });

  document.getElementById('logoutBtn')?.addEventListener('click', async () => {
    await signOutAdmin();
  });

  document.querySelectorAll('.sidebar-btn').forEach((btn) => {
    btn.addEventListener('click', () => openSection(btn.dataset.section));
  });

  document.querySelectorAll('.kpi-card').forEach((card) => {
    card.addEventListener('click', () => openSection(card.dataset.jump));
  });

  document.getElementById('sidebarToggleBtn')?.addEventListener('click', () => {
    document.getElementById('adminSidebar')?.classList.toggle('open');
  });

  document.getElementById('adminAddBtn')?.addEventListener('click', () => openEditor(null));
  document.getElementById('adminRefreshBtn')?.addEventListener('click', () => {
    openSection(currentSection);
    refreshKpis();
  });

  document.getElementById('adminSearchInput')?.addEventListener('input', (e) => {
    const q = String(e.target.value || '').trim().toLowerCase();
    const schema = TABLE_SCHEMAS[currentSection];
    if (!schema) return;
    const filtered = q
      ? currentRows.filter((row) => Object.values(row).some((v) => String(v ?? '').toLowerCase().includes(q)))
      : currentRows;
    document.getElementById('panelMeta').textContent = `${filtered.length} ${q ? 'matched' : 'items'}`;
    renderTable(filtered, schema);
  });

  document.getElementById('seedDataBtn')?.addEventListener('click', async () => {
    const btn = document.getElementById('seedDataBtn');
    btn.disabled = true;
    btn.textContent = 'Seeding...';
    try {
      const added = await seedInitialDatabase('all');
      showToast(added > 0 ? `Imported ${added} starter items into Firestore` : 'All collections already have data');
      await refreshKpis();
      if (currentSection !== 'settings') await openSection(currentSection);
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err));
    } finally {
      btn.disabled = false;
      btn.textContent = 'Seed Starter Data';
    }
  });

  document.getElementById('editorForm')?.addEventListener('submit', handleEditorSubmit);
  document.getElementById('editorModalClose')?.addEventListener('click', closeEditor);
  document.getElementById('editorCancelBtn')?.addEventListener('click', closeEditor);
  document.getElementById('editorModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'editorModal') closeEditor();
  });

  document.getElementById('uploadProvider')?.addEventListener('change', (e) => syncProviderUi(e.target.value));
  document.getElementById('mediaSettingsForm')?.addEventListener('submit', handleSaveMediaSettings);
});
