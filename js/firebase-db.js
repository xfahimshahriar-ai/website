/* ============================================================
   FIREBASE CLIENT MODULE — Fahim Shahriar Website
   Uses Firebase Web Modular SDK (Firestore + Auth + Storage)
   with strict schema sanitization and structured error handling.
   ============================================================ */

import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  getDocFromServer,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js';
import {
  getStorage,
  ref as storageRef,
  uploadBytes,
  getDownloadURL
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-storage.js';

export const ADMIN_EMAIL = 'fahim.shahriar.bds@gmail.com';
export const DEFAULT_CLOUDINARY_CLOUD_NAME = 'ltd7gw9d';

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
});

let app = null;
let db = null;
let auth = null;
let storage = null;
let googleProvider = null;
let initPromise = null;

function buildErrorInfo(error, operationType, path) {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid || null,
      email: auth?.currentUser?.email || null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
      isAnonymous: auth?.currentUser?.isAnonymous ?? null,
      tenantId: auth?.currentUser?.tenantId || null,
      providerInfo: (auth?.currentUser?.providerData || []).map((provider) => ({
        providerId: provider.providerId || null,
        email: provider.email || null
      }))
    },
    operationType,
    path: path || null
  };
}

export function handleFirestoreError(error, operationType, path) {
  const errInfo = buildErrorInfo(error, operationType, path);
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function parseFirestoreErrorMessage(err) {
  if (!err) return 'Unexpected error.';
  try {
    const parsed = JSON.parse(err.message);
    if (parsed && parsed.error) {
      if (parsed.error.toLowerCase().includes('quota exceeded')) {
        return 'Firebase daily free quota exceeded. Please try again tomorrow.';
      }
      if (parsed.error.toLowerCase().includes('permission')) {
        return 'Permission denied. Please sign in with the authorized admin Google account.';
      }
      return parsed.error;
    }
  } catch {}
  return err.message || 'Unexpected error.';
}

async function testConnection() {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function initFirebase() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const cfg = await fetch('/firebase-applet-config.json', { cache: 'no-store' }).then((r) => {
      if (!r.ok) throw new Error('Unable to load Firebase configuration.');
      return r.json();
    });
    app = getApps().length ? getApp() : initializeApp(cfg);
    // CRITICAL: Explicitly pass cfg.firestoreDatabaseId
    db = getFirestore(app, cfg.firestoreDatabaseId);
    auth = getAuth(app);
    storage = cfg.storageBucket ? getStorage(app) : null;
    googleProvider = new GoogleAuthProvider();
    googleProvider.setCustomParameters({ prompt: 'select_account' });

    if (typeof window !== 'undefined') {
      testConnection();
    }
    return { app, db, auth, storage, cfg };
  })();
  return initPromise;
}

export function getFirebaseAuth() {
  return auth;
}

export function getCurrentUser() {
  return auth?.currentUser || null;
}

export function subscribeAuth(callback) {
  return initFirebase().then(({ auth: a }) => onAuthStateChanged(a, callback));
}

export async function signInAdminWithGoogle() {
  await initFirebase();
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutAdmin() {
  await initFirebase();
  await signOut(auth);
}

export async function checkIsAdminUser(user) {
  if (!user || !user.emailVerified) return false;
  if (String(user.email || '').toLowerCase() === ADMIN_EMAIL) return true;
  try {
    await initFirebase();
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

/* ---- SANITIZERS & VALIDATION (Synced with firebase-blueprint.json) ---- */
const SAFE_HTTP_URL_RE = /^https?:\/\/.+/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clampStr(val, maxLen) {
  return String(val ?? '').trim().slice(0, maxLen);
}

function cleanHttpUrl(val, allowEmpty = true) {
  const s = clampStr(val, 1000);
  if (!s) return allowEmpty ? '' : '';
  if (allowEmpty && s === '#') return '#';
  return SAFE_HTTP_URL_RE.test(s) ? s : '';
}

function toSortOrder(val, fallback = 1) {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.min(n, 100000);
}

function cleanPayload(tableName, input, uid, isCreate) {
  const nowField = { updatedAt: serverTimestamp() };
  const createFields = isCreate ? { createdBy: uid, createdAt: serverTimestamp() } : {};

  if (tableName === 'resources') {
    const allowedTypes = ['PDF', 'Slides', 'Guide', 'Drive', 'Question Bank', 'Sheet'];
    const fileType = allowedTypes.includes(input.fileType) ? input.fileType : 'PDF';
    const fileUrl = cleanHttpUrl(input.fileUrl, false);
    if (!fileUrl) throw new Error('A valid https:// file or PDF link is required.');
    const title = clampStr(input.title, 200);
    if (!title) throw new Error('Resource title is required.');
    return {
      title,
      category: clampStr(input.category || 'BDS Notes', 60) || 'BDS Notes',
      subject: clampStr(input.subject || '', 100),
      fileType,
      fileSize: clampStr(input.fileSize || '', 40),
      fileUrl,
      description: clampStr(input.description || '', 1200),
      published: input.published !== false,
      sortOrder: toSortOrder(input.sortOrder, 1),
      ...createFields,
      ...nowField
    };
  }

  if (tableName === 'gallery_photos') {
    const imageUrl = cleanHttpUrl(input.imageUrl, false);
    if (!imageUrl) throw new Error('Please upload an image or provide a valid https:// image URL.');
    return {
      imageUrl,
      caption: clampStr(input.caption || '', 300),
      category: clampStr(input.category || 'Campus', 60) || 'Campus',
      published: input.published !== false,
      sortOrder: toSortOrder(input.sortOrder, 1),
      ...createFields,
      ...nowField
    };
  }

  if (tableName === 'projects') {
    const title = clampStr(input.title, 160);
    if (!title) throw new Error('Project title is required.');
    return {
      title,
      category: clampStr(input.category || 'Education', 60) || 'Education',
      description: clampStr(input.description || '', 800),
      details: clampStr(input.details || '', 2000),
      imageUrl: cleanHttpUrl(input.imageUrl || '', true),
      link: cleanHttpUrl(input.link || '#', true),
      published: input.published !== false,
      sortOrder: toSortOrder(input.sortOrder, 1),
      ...createFields,
      ...nowField
    };
  }

  if (tableName === 'blog_posts') {
    const title = clampStr(input.title, 220);
    if (!title) throw new Error('Article title is required.');
    return {
      title,
      category: clampStr(input.category || 'Dentistry', 60) || 'Dentistry',
      imageUrl: cleanHttpUrl(input.imageUrl || '', true),
      date: clampStr(input.date || new Date().toISOString().slice(0, 10), 32),
      readTime: clampStr(input.readTime || '4 min', 24),
      summary: clampStr(input.summary || '', 800),
      content: clampStr(input.content || '', 15000),
      link: cleanHttpUrl(input.link || '', true),
      published: input.published !== false,
      sortOrder: toSortOrder(input.sortOrder, 1),
      ...createFields,
      ...nowField
    };
  }

  if (tableName === 'services') {
    const title = clampStr(input.title, 160);
    if (!title) throw new Error('Service title is required.');
    return {
      title,
      category: clampStr(input.category || 'Mentorship', 60) || 'Mentorship',
      price: clampStr(input.price || '', 60),
      description: clampStr(input.description || '', 1000),
      published: input.published !== false,
      sortOrder: toSortOrder(input.sortOrder, 1),
      ...createFields,
      ...nowField
    };
  }

  if (tableName === 'achievements') {
    const title = clampStr(input.title, 160);
    if (!title) throw new Error('Achievement title is required.');
    return {
      title,
      year: clampStr(input.year || '', 20),
      description: clampStr(input.description || '', 800),
      published: input.published !== false,
      sortOrder: toSortOrder(input.sortOrder, 1),
      ...createFields,
      ...nowField
    };
  }

  if (tableName === 'testimonials') {
    const name = clampStr(input.name, 120);
    const feedback = clampStr(input.feedback, 2000);
    if (!name || !feedback) throw new Error('Name and feedback are required.');
    return {
      name,
      role: clampStr(input.role || '', 100),
      about: clampStr(input.about || '', 100),
      feedback,
      imageUrl: cleanHttpUrl(input.imageUrl || '', true),
      link: cleanHttpUrl(input.link || '', true),
      published: input.published !== false,
      sortOrder: toSortOrder(input.sortOrder, 1),
      ...createFields,
      ...nowField
    };
  }

  if (tableName === 'cvs') {
    const title = clampStr(input.title, 160);
    const downloadUrl = cleanHttpUrl(input.downloadUrl, false);
    if (!title || !downloadUrl) throw new Error('CV title and valid https:// download URL are required.');
    return {
      title,
      category: clampStr(input.category || 'Academic', 60),
      downloadUrl,
      accessNote: clampStr(input.accessNote || '', 240),
      published: input.published !== false,
      sortOrder: toSortOrder(input.sortOrder, 1),
      ...createFields,
      ...nowField
    };
  }

  throw new Error('Unknown collection: ' + tableName);
}

/* ---- PUBLIC READS (Bounded with limit, aligned with Firestore rules) ---- */
export async function fetchPublishedCollection(tableName, maxItems = 100) {
  await initFirebase();
  try {
    const q = query(
      collection(db, tableName),
      where('published', '==', true),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    rows.sort((a, b) => (Number(a.sortOrder ?? 999) - Number(b.sortOrder ?? 999)));
    return rows;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, tableName);
  }
}

/* ---- ADMIN READS & WRITES ---- */
export async function fetchAdminCollection(tableName, maxItems = 200) {
  await initFirebase();
  try {
    const q = query(collection(db, tableName), limit(maxItems));
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (tableName === 'messages' || tableName === 'bookings') {
      rows.sort((a, b) => {
        const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        return tb - ta;
      });
    } else {
      rows.sort((a, b) => (Number(a.sortOrder ?? 999) - Number(b.sortOrder ?? 999)));
    }
    return rows;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, tableName);
  }
}

export async function createContentDoc(tableName, input) {
  await initFirebase();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Admin sign-in required.');
  const payload = cleanPayload(tableName, input, uid, true);
  try {
    const docRef = await addDoc(collection(db, tableName), payload);
    return { id: docRef.id, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, tableName);
  }
}

export async function updateContentDoc(tableName, id, input) {
  await initFirebase();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Admin sign-in required.');
  const payload = cleanPayload(tableName, input, uid, false);
  const path = `${tableName}/${id}`;
  try {
    await updateDoc(doc(db, tableName, id), payload);
    return { id, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateInquiryStatus(tableName, id, status) {
  await initFirebase();
  const allowed = tableName === 'messages' ? ['new', 'read', 'archived'] : ['pending', 'confirmed', 'completed'];
  if (!allowed.includes(status)) throw new Error('Invalid status.');
  const path = `${tableName}/${id}`;
  try {
    await updateDoc(doc(db, tableName, id), { status });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteContentDoc(tableName, id) {
  await initFirebase();
  const path = `${tableName}/${id}`;
  try {
    await deleteDoc(doc(db, tableName, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* ---- PUBLIC INQUIRY SUBMISSIONS (Messages & Bookings) ---- */
export async function submitContactMessage({ name, email, subject, message }) {
  await initFirebase();
  const cleanName = clampStr(name, 120);
  const cleanEmail = clampStr(email, 180);
  const cleanSubject = clampStr(subject || '', 200);
  const cleanMessage = clampStr(message, 4000);

  if (!cleanName) throw new Error('Please enter your name.');
  if (!EMAIL_RE.test(cleanEmail)) throw new Error('Please enter a valid email address.');
  if (!cleanMessage) throw new Error('Please write your message.');

  const payload = {
    name: cleanName,
    email: cleanEmail,
    subject: cleanSubject,
    message: cleanMessage,
    status: 'new',
    createdAt: serverTimestamp()
  };

  try {
    const ref = await addDoc(collection(db, 'messages'), payload);
    return { id: ref.id };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'messages');
  }
}

export async function submitServiceBooking(data) {
  await initFirebase();
  const allowedGateways = ['bKash', 'Nagad', 'Upay', 'Rocket', 'Direct'];
  const cleanName = clampStr(data.name, 120);
  const cleanMobile = clampStr(data.mobile, 40);
  const cleanService = clampStr(data.serviceTitle, 160);
  const cleanGateway = allowedGateways.includes(data.paymentGateway) ? data.paymentGateway : 'Direct';

  if (!cleanName || cleanMobile.length < 6 || !cleanService) {
    throw new Error('Please fill in your name, phone number, and selected service.');
  }

  const payload = {
    name: cleanName,
    mobile: cleanMobile,
    location: clampStr(data.location || '', 240),
    serviceTitle: cleanService,
    amount: clampStr(data.amount || '', 60),
    paymentGateway: cleanGateway,
    paymentNumber: clampStr(data.paymentNumber || '', 40),
    trxId: clampStr(data.trxId || '', 80),
    notes: clampStr(data.notes || '', 1500),
    status: 'pending',
    createdAt: serverTimestamp()
  };

  try {
    const ref = await addDoc(collection(db, 'bookings'), payload);
    return { id: ref.id };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'bookings');
  }
}

/* ---- MEDIA UPLOAD SETTINGS & DIRECT IMAGE UPLOAD ---- */
export async function getMediaSettings() {
  await initFirebase();
  const defaults = {
    uploadProvider: 'cloudinary',
    cloudinaryCloudName: DEFAULT_CLOUDINARY_CLOUD_NAME,
    cloudinaryUploadPreset: ''
  };
  try {
    const snap = await getDoc(doc(db, 'site_settings', 'media'));
    if (snap.exists()) {
      const d = snap.data();
      return {
        uploadProvider: ['cloudinary', 'firebase_storage', 'url_only'].includes(d.uploadProvider) ? d.uploadProvider : 'cloudinary',
        cloudinaryCloudName: clampStr(d.cloudinaryCloudName || DEFAULT_CLOUDINARY_CLOUD_NAME, 120),
        cloudinaryUploadPreset: clampStr(d.cloudinaryUploadPreset || '', 120)
      };
    }
    return defaults;
  } catch {
    return defaults;
  }
}

export async function saveMediaSettings({ uploadProvider, cloudinaryCloudName, cloudinaryUploadPreset }) {
  await initFirebase();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Admin sign-in required.');
  const allowed = ['cloudinary', 'firebase_storage', 'url_only'];
  const payload = {
    uploadProvider: allowed.includes(uploadProvider) ? uploadProvider : 'cloudinary',
    cloudinaryCloudName: clampStr(cloudinaryCloudName || '', 120),
    cloudinaryUploadPreset: clampStr(cloudinaryUploadPreset || '', 120),
    updatedBy: uid,
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'site_settings', 'media'), payload, { merge: false });
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'site_settings/media');
  }
}

export async function compressImageToWebp(file, maxWidth = 1600, quality = 0.84) {
  if (!file || !file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }
  const bitmap = await createImageBitmap(file);
  const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Image compression failed.'))),
      'image/webp',
      quality
    );
  });
  const baseName = (file.name || 'image').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60);
  return {
    blob,
    fileName: `${baseName || 'image'}_${Date.now()}.webp`,
    originalBytes: file.size,
    compressedBytes: blob.size,
    width,
    height
  };
}

export async function uploadImageAsset(file, folder = 'gallery') {
  const settings = await getMediaSettings();
  const compressed = await compressImageToWebp(file);

  if (settings.uploadProvider === 'cloudinary') {
    const cloudName = settings.cloudinaryCloudName || DEFAULT_CLOUDINARY_CLOUD_NAME;
    const preset = settings.cloudinaryUploadPreset;
    if (!preset) {
      throw new Error('Cloudinary Unsigned Upload Preset is not set yet. Open the Media Settings tab in Admin Panel and add your preset name (or switch to Firebase Storage).');
    }
    const formData = new FormData();
    formData.append('file', compressed.blob, compressed.fileName);
    formData.append('upload_preset', preset);
    formData.append('folder', `fahim-site/${folder}`);

    const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
      method: 'POST',
      body: formData
    });
    const json = await res.json();
    if (!res.ok || !json.secure_url) {
      throw new Error(json?.error?.message || 'Cloudinary upload failed. Check your cloud name and unsigned upload preset.');
    }
    return {
      url: json.secure_url,
      ...compressed,
      provider: 'cloudinary'
    };
  }

  if (settings.uploadProvider === 'firebase_storage') {
    await initFirebase();
    if (!storage) {
      throw new Error('Firebase Storage bucket is not configured.');
    }
    const path = `uploads/${folder}/${compressed.fileName}`;
    const ref = storageRef(storage, path);
    await uploadBytes(ref, compressed.blob, { contentType: 'image/webp' });
    const url = await getDownloadURL(ref);
    return {
      url,
      ...compressed,
      provider: 'firebase_storage'
    };
  }

  throw new Error('Direct uploads are disabled (URL-only mode). Change the provider in Media Settings.');
}

/* ---- CURATED FALLBACK / INITIAL SEED DATA ---- */
export const INITIAL_SEED_DATA = {
  resources: [
    {
      title: 'First Year BDS Anatomy — High-Yield Viva Guide',
      category: 'BDS Notes',
      subject: 'Head & Neck Anatomy',
      fileType: 'PDF',
      fileSize: 'Study Guide',
      fileUrl: 'https://sites.google.com/view/medixm/home',
      description: 'Structured revision topics, osteology checkpoints, and exam-oriented anatomy prompts tailored for BDS students.',
      published: true,
      sortOrder: 1
    },
    {
      title: 'Dental & Medical Admission Question Bank (8,000+ MCQs)',
      category: 'Admission Guide',
      subject: 'Biology · Chemistry · Physics',
      fileType: 'Question Bank',
      fileSize: 'Online Portal',
      fileUrl: 'https://sites.google.com/view/medixm/home',
      description: 'Textbook-based practice questions, syllabus roadmaps, and curated reference PDFs for admission candidates.',
      published: true,
      sortOrder: 2
    },
    {
      title: 'DTC Active-Recall Question Cards',
      category: 'Question Bank',
      subject: 'Dental Core Revision',
      fileType: 'Guide',
      fileSize: 'Web App',
      fileUrl: 'https://bds-to-bcs.vercel.app/',
      description: 'Save high-yield questions, revisit forgotten topics quickly, and review key chapters before professional exams.',
      published: true,
      sortOrder: 3
    }
  ],
  gallery_photos: [
    { imageUrl: 'https://res.cloudinary.com/ltd7gw9d/image/upload/v1791655293/3.jpg', caption: 'Batch Day of CMC 66-35', category: 'CMC', published: true, sortOrder: 1 },
    { imageUrl: 'https://res.cloudinary.com/ltd7gw9d/image/upload/v1791655291/26.jpg', caption: 'চমেকের লাইব্রেরিতে', category: 'CMC', published: true, sortOrder: 2 },
    { imageUrl: 'https://res.cloudinary.com/ltd7gw9d/image/upload/v1791655294/14.jpg', caption: 'চট্টগ্রাম মেডিকেল কলেজ টার্ফে খেলাধুলার সময়।', category: 'Campus', published: true, sortOrder: 3 },
    { imageUrl: 'https://res.cloudinary.com/ltd7gw9d/image/upload/v1791655293/2.jpg', caption: 'Medilogy Invitation for Hunting Medical College', category: 'Events', published: true, sortOrder: 4 },
    { imageUrl: 'https://res.cloudinary.com/ltd7gw9d/image/upload/v1791655294/11.jpg', caption: 'খৈয়াছড়া ঝর্ণা, চট্টগ্রাম', category: 'Travel', published: true, sortOrder: 5 },
    { imageUrl: 'https://res.cloudinary.com/ltd7gw9d/image/upload/v1791655294/8.jpg', caption: 'BUET Campus Visiting Memory 2022', category: 'Campus', published: true, sortOrder: 6 },
    { imageUrl: 'https://res.cloudinary.com/ltd7gw9d/image/upload/v1791655295/17.jpg', caption: 'রমনা পার্ক, ঢাকা', category: 'Travel', published: true, sortOrder: 7 },
    { imageUrl: 'https://res.cloudinary.com/ltd7gw9d/image/upload/v1791655291/WhatsApp_Image_2026-09-03_at_3.01.14_PM.jpg', caption: 'Cox\'s Bazar Night View', category: 'Travel', published: true, sortOrder: 8 },
    { imageUrl: 'https://res.cloudinary.com/ltd7gw9d/image/upload/v1791655293/4.jpg', caption: 'জাতীয় জাদুঘর, ঢাকা', category: 'Events', published: true, sortOrder: 9 }
  ],
  projects: [
    {
      title: 'DTC Web App',
      category: 'Education',
      description: 'An active-recall question-card system to save studied topics and refresh forgotten knowledge through quick revision.',
      details: 'Organized by subject and chapter with high-yield flashcards designed for rapid dental and medical exam preparation.',
      imageUrl: '',
      link: 'https://bds-to-bcs.vercel.app/',
      published: true,
      sortOrder: 1
    },
    {
      title: 'MediXm',
      category: 'Education',
      description: 'Created 8,000+ original textbook-based questions and organized free PDFs, notes, and videos for admission aspirants.',
      details: 'Large-scale question bank repository with syllabus roadmaps and structured exam preparation resources.',
      imageUrl: '',
      link: 'https://sites.google.com/view/medixm/home',
      published: true,
      sortOrder: 2
    },
    {
      title: 'Omega Tuition Media',
      category: 'Community',
      description: 'Connecting school and college students with verified tutors through a simple, transparent local platform.',
      details: 'Bridging hundreds of tutors with learners across Chattogram and Cumilla.',
      imageUrl: '',
      link: 'https://www.facebook.com/omega.tuition.media',
      published: true,
      sortOrder: 3
    },
    {
      title: 'Food Order Web App',
      category: 'Automation',
      description: 'A digital Sehri meal-ordering system that collects student orders cleanly and eliminates paper tokens.',
      details: 'Automated dining workflow streamlining hostel food requests and meal counts during Ramadan.',
      imageUrl: '',
      link: 'https://food-peach-three-45.vercel.app/',
      published: true,
      sortOrder: 4
    }
  ],
  blog_posts: [
    {
      title: 'আমি কেন স্বাস্থ্যসেবা ও প্রযুক্তিকে একসঙ্গে কাজে লাগাতে চাই',
      category: 'Vision',
      imageUrl: 'https://res.cloudinary.com/ltd7gw9d/image/upload/fahim200KB.png',
      date: '2026-10-10',
      readTime: '4 min',
      summary: 'চিকিৎসাবিজ্ঞান এবং আধুনিক প্রযুক্তির সমন্বয় কীভাবে স্বাস্থ্যসেবা ও শিক্ষাক্ষেত্রে নতুন দিগন্ত উন্মোচন করতে পারে তা নিয়ে আমার ভাবনা।',
      content: 'চিকিৎসাবিজ্ঞান এবং আধুনিক প্রযুক্তির সমন্বয় কীভাবে স্বাস্থ্যসেবা ও শিক্ষাক্ষেত্রে নতুন দিগন্ত উন্মোচন করতে পারে তা নিয়ে আমার ভাবনা। শিক্ষার্থী ও রোগীদের জন্য নির্ভরযোগ্য তথ্য, সহজবোধ্য ডিজিটাল রিসোর্স এবং কার্যকরী ওয়েব টুল তৈরি করাই আমার লক্ষ্য।',
      link: '',
      published: true,
      sortOrder: 1
    }
  ],
  services: [
    {
      title: 'HSC Home Tutoring — Biology & Chemistry',
      category: 'Tuition',
      price: '9,000 BDT / month',
      description: '3 days per week, 1 hour per session. Concept-first preparation focused on board and medical admission fundamentals.',
      published: true,
      sortOrder: 1
    },
    {
      title: 'Academic & Admission Mentorship',
      category: 'Mentorship',
      price: '1,000 BDT',
      description: 'One-on-one study plan review, resource roadmap, and exam strategy session for HSC and medical/dental aspirants.',
      published: true,
      sortOrder: 2
    }
  ],
  achievements: [
    {
      title: 'Admission to Chattogram Medical College (Dental Unit)',
      year: '2024',
      description: 'Secured admission to BDS at CMC with 285/300 marks (95%) in the national medical & dental admission test.',
      published: true,
      sortOrder: 1
    },
    {
      title: 'Built 8,000+ Original Admission Questions',
      year: '2024–2026',
      description: 'Authored and organized textbook-aligned MCQ banks and free PDF study guides through MediXm.',
      published: true,
      sortOrder: 2
    },
    {
      title: 'HSC & SSC — GPA 5.00 (Science)',
      year: '2020 & 2022',
      description: 'Achieved GPA 5.00 in both Secondary (Ramkrishnapur KKRK High School) and Higher Secondary (Ramkrishnapur College).',
      published: true,
      sortOrder: 3
    }
  ],
  testimonials: [
    {
      name: 'Nahomir Islam Chowdhury',
      role: 'Peer & Reviewer',
      about: 'Website & Projects',
      feedback: 'Exceptionally well conceived and meticulously executed. The clear presentation of medical and educational content reflects precision, technical curiosity, and a genuine focus on helping learners.',
      imageUrl: '',
      link: 'https://www.linkedin.com/in/nahomirislamchowdhury/',
      published: true,
      sortOrder: 1
    }
  ],
  cvs: [
    {
      title: 'Academic & Student CV',
      category: 'Academic',
      downloadUrl: 'https://fahimshahriar.com.bd',
      accessNote: 'Updated profile summary — request private PDF via contact form if needed.',
      published: true,
      sortOrder: 1
    }
  ]
};

export async function seedInitialDatabase(collectionName = 'all') {
  await initFirebase();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Admin sign-in required.');

  const targets = collectionName === 'all'
    ? Object.keys(INITIAL_SEED_DATA)
    : (INITIAL_SEED_DATA[collectionName] ? [collectionName] : []);

  let added = 0;
  for (const col of targets) {
    const existingSnap = await getDocs(query(collection(db, col), limit(1)));
    if (!existingSnap.empty) continue;
    const rows = INITIAL_SEED_DATA[col] || [];
    for (const row of rows) {
      const id = `seed_${col}_${row.sortOrder}`;
      const payload = cleanPayload(col, row, uid, true);
      await setDoc(doc(db, col, id), payload);
      added++;
    }
  }
  return added;
}
