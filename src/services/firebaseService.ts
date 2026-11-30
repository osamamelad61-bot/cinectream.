import {
  updateProfile,
  updatePassword,
  verifyBeforeUpdateEmail,
  deleteUser,
} from 'firebase/auth';
import {
  collection,
  addDoc,
  query,
  where,
  getDocs,
  deleteDoc,
  doc,
  setDoc,
  updateDoc,
  orderBy,
  serverTimestamp,
  getDoc,
  Timestamp,
} from 'firebase/firestore';

import { db, auth } from './firebase';
import { getSafeImageUrl } from '@/utils/security';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
  AUTH = 'auth',
}

export type FeedbackCategory =
  | 'missing_content'
  | 'feature_request'
  | 'bug_report'
  | 'general_review';

export type FeedbackStatus = 'new' | 'reviewed' | 'planned' | 'resolved';

export interface FeedbackItem {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhoto?: string | null;
  category: FeedbackCategory;
  rating: number;
  subject: string;
  message: string;
  status: FeedbackStatus;
  adminReply?: string;
  createdAt: Date;
  updatedAt: Date;
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
  };

  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// ----------------------------
// UTILS
// ----------------------------

const sanitizeData = (data: Record<string, any>) => {
  return Object.fromEntries(
    Object.entries(data).filter(([_, v]) => v !== undefined)
  );
};

const toDateSafe = (val: any): Date => {
  if (!val) return new Date();
  if (val instanceof Timestamp) return val.toDate();
  if (typeof val?.toDate === 'function') return val.toDate();
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
};

/* ---------------- FAVORITES ---------------- */

export const addToFavorites = async (userId: string, movie: any, mediaType: string) => {
  const path = 'favorites';
  const safeMediaType = mediaType === 'tv' ? 'tv' : 'movie';
  const safeItemId = Math.trunc(Number(movie.id));
  if (!Number.isInteger(safeItemId) || safeItemId <= 0) {
    throw new Error('Invalid item ID');
  }

  try {
    const docRef = await addDoc(
      collection(db, path),
      sanitizeData({
        userId: String(userId).slice(0, 128),
        itemId: safeItemId,
        mediaType: safeMediaType,
        title: String(movie.title || movie.name || 'Untitled').slice(0, 300),
        posterPath: movie.poster_path ? String(movie.poster_path).slice(0, 500) : null,
        addedAt: serverTimestamp(),
      })
    );

    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
};

export const removeFromFavorites = async (favoriteId: string): Promise<boolean> => {
  const path = `favorites/${favoriteId}`;
  try {
    await deleteDoc(doc(db, 'favorites', favoriteId));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
};

export const getFavorites = async (userId: string): Promise<any[]> => {
  const path = 'favorites';
  try {
    const q = query(collection(db, path), where('userId', '==', userId));
    const snapshot = await getDocs(q);

    return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
};

/* ---------------- COMMENTS ---------------- */

export const addComment = async (itemId: number, text: string, rating: number) => {
  if (!auth.currentUser) return;

  const path = 'comments';
  const safeItemId = Math.trunc(Number(itemId));
  const trimmedText = String(text || '').trim().slice(0, 1000);
  const clampedRating = Math.max(0, Math.min(10, Number(rating) || 0));
  const safeName = (auth.currentUser.displayName || 'مستخدم').trim().slice(0, 100) || 'مستخدم';
  const safePhoto = getSafeImageUrl(auth.currentUser.photoURL, '').slice(0, 2048) || null;

  if (!Number.isInteger(safeItemId) || safeItemId <= 0 || trimmedText.length === 0) {
    throw new Error('Invalid comment payload');
  }

  try {
    await addDoc(collection(db, path), {
      itemId: safeItemId,
      userId: auth.currentUser.uid,
      userName: safeName,
      userPhoto: safePhoto,
      text: trimmedText,
      rating: clampedRating,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
};

export const getComments = async (itemId: number): Promise<any[]> => {
  const path = 'comments';
  const safeItemId = Math.trunc(Number(itemId));

  try {
    const q = query(
      collection(db, path),
      where('itemId', '==', safeItemId),
      orderBy('createdAt', 'desc')
    );

    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ...data,
        createdAt: toDateSafe(data.createdAt).toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
};

/* ---------------- USER PROFILE ---------------- */

export const createUserProfile = async (user: any) => {
  const userRef = doc(db, 'users', user.uid);

  try {
    const snap = await getDoc(userRef);

    if (!snap.exists()) {
      const safePhoto = getSafeImageUrl(user.photoURL, '').slice(0, 150000) || null;
      await setDoc(
        userRef,
        sanitizeData({
          uid: String(user.uid).slice(0, 128),
          email: String(user.email || '').slice(0, 254),
          displayName: user.displayName ? String(user.displayName).slice(0, 100) : null,
          photoURL: safePhoto,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone.slice(0, 100),
          lastUpdated: serverTimestamp(),
        })
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
};

export const getUserProfile = async (userId: string) => {
  try {
    const userRef = doc(db, 'users', userId);
    const snap = await getDoc(userRef);

    return snap.exists() ? snap.data() : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${userId}`);
  }
};

export const updateUserSettings = async (userId: string, settings: any) => {
  const userRef = doc(db, 'users', userId);
  const safeSettings: Record<string, any> = {};

  if (settings.displayName !== undefined) {
    safeSettings.displayName = String(settings.displayName).trim().slice(0, 100);
  }
  if (settings.photoURL !== undefined) {
    const safeUrl = getSafeImageUrl(settings.photoURL, '');
    if (safeUrl && safeUrl.length <= 150000) {
      safeSettings.photoURL = safeUrl;
    } else if (!settings.photoURL) {
      safeSettings.photoURL = null;
    }
  }
  if (settings.bio !== undefined) {
    safeSettings.bio = String(settings.bio).trim().slice(0, 500);
  }
  if (settings.birthDate !== undefined) {
    safeSettings.birthDate = String(settings.birthDate).trim().slice(0, 30);
  }
  if (settings.country !== undefined) {
    safeSettings.country = String(settings.country).trim().slice(0, 100);
  }

  try {
    const currentUser = auth.currentUser;
    if (currentUser) {
      const authUpdates: any = {};
      if (safeSettings.displayName !== undefined) authUpdates.displayName = safeSettings.displayName;
      if (
        typeof safeSettings.photoURL === 'string' &&
        safeSettings.photoURL.startsWith('https://') &&
        safeSettings.photoURL.length <= 2048
      ) {
        authUpdates.photoURL = safeSettings.photoURL;
      }

      if (Object.keys(authUpdates).length > 0) {
        await updateProfile(currentUser, authUpdates);
      }
    }

    await setDoc(
      userRef,
      sanitizeData({
        ...safeSettings,
        lastUpdated: serverTimestamp(),
      }),
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
  }
};

export const changeUserPassword = async (newPassword: string) => {
  if (!auth.currentUser) throw new Error('No user logged in');
  try {
    await updatePassword(auth.currentUser, newPassword);
  } catch (error) {
    handleFirestoreError(error, OperationType.AUTH, 'auth/updatePassword');
  }
};

export const changeUserEmail = async (newEmail: string) => {
  if (!auth.currentUser) throw new Error('No user logged in');
  try {
    await verifyBeforeUpdateEmail(auth.currentUser, newEmail);
  } catch (error) {
    handleFirestoreError(error, OperationType.AUTH, 'auth/verifyBeforeUpdateEmail');
  }
};

export const deleteUserAccount = async () => {
  if (!auth.currentUser) throw new Error('No user logged in');
  const userId = auth.currentUser.uid;
  try {
    await deleteDoc(doc(db, 'users', userId));
    await deleteUser(auth.currentUser);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${userId}`);
  }
};

/* ---------------- WATCHING PROGRESS ---------------- */

export const saveWatchingProgress = async (userId: string, progress: any) => {
  const path = `users/${userId}/progress`;
  const safeType = progress.type === 'tv' ? 'tv' : 'movie';
  const safeId = String(progress.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!safeId) return;

  try {
    const progressRef = doc(db, 'users', userId, 'progress', `${safeType}_${safeId}`);
    await setDoc(
      progressRef,
      sanitizeData({
        id: safeId,
        type: safeType,
        title: String(progress.title || 'Untitled').slice(0, 300),
        posterPath: progress.posterPath ? String(progress.posterPath).slice(0, 500) : null,
        progress: Math.max(0, Math.min(100, Number(progress.progress) || 0)),
        season:
          progress.season !== undefined
            ? Math.max(0, Math.min(500, Math.trunc(Number(progress.season) || 0)))
            : undefined,
        episode:
          progress.episode !== undefined
            ? Math.max(0, Math.min(5000, Math.trunc(Number(progress.episode) || 0)))
            : undefined,
        updatedAt: serverTimestamp(),
      }),
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
};

export const getWatchingProgress = async (userId: string): Promise<any[]> => {
  const path = `users/${userId}/progress`;
  try {
    const q = query(collection(db, 'users', userId, 'progress'), orderBy('updatedAt', 'desc'));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => ({ ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
};

export const clearWatchingProgress = async (userId: string) => {
  const path = `users/${userId}/progress`;
  try {
    const snapshot = await getDocs(collection(db, 'users', userId, 'progress'));
    const deletes = snapshot.docs.map((d) => deleteDoc(d.ref));
    await Promise.all(deletes);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
};

/* ---------------- USER FEEDBACK ("رأيك يهمنا") ---------------- */

export interface SubmitFeedbackInput {
  category: FeedbackCategory;
  rating: number;
  subject: string;
  message: string;
}

export const submitFeedback = async (
  input: SubmitFeedbackInput
): Promise<{ id: string; emailed: boolean }> => {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email || !currentUser.emailVerified) {
    throw new Error('AUTH_REQUIRED');
  }

  const subject = input.subject.trim().slice(0, 120);
  const message = input.message.trim().slice(0, 1500);
  const rating = Math.max(1, Math.min(5, Math.trunc(Number(input.rating) || 5)));

  if (subject.length < 2 || message.length < 5) {
    throw new Error('VALIDATION_FAILED');
  }

  const userName = (currentUser.displayName || currentUser.email.split('@')[0] || 'User')
    .trim()
    .slice(0, 100);
  const userPhoto = getSafeImageUrl(currentUser.photoURL, '').slice(0, 2048) || null;

  const path = 'feedback';
  let docId = '';

  try {
    const docRef = await addDoc(collection(db, path), {
      userId: currentUser.uid,
      userName,
      userEmail: currentUser.email,
      userPhoto,
      category: input.category,
      rating,
      subject,
      message,
      status: 'new' as FeedbackStatus,
      adminReply: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    docId = docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  // Trigger instant email notification to osamamelad61@gmail.com (non-blocking if SMTP not yet configured)
  let emailed = false;
  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch('/api/feedback/notify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        category: input.category,
        rating,
        subject,
        message,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      emailed = Boolean(data.emailed);
    }
  } catch (notifyErr) {
    console.warn('Feedback email notification skipped:', notifyErr);
  }

  return { id: docId, emailed };
};

const mapFeedbackDoc = (d: any): FeedbackItem => {
  const data = d.data();
  return {
    id: d.id,
    userId: data.userId,
    userName: data.userName || 'User',
    userEmail: data.userEmail || '',
    userPhoto: data.userPhoto || null,
    category: data.category || 'general_review',
    rating: Number(data.rating) || 5,
    subject: data.subject || '',
    message: data.message || '',
    status: data.status || 'new',
    adminReply: data.adminReply || '',
    createdAt: toDateSafe(data.createdAt),
    updatedAt: toDateSafe(data.updatedAt),
  };
};

export const getUserFeedback = async (userId: string): Promise<FeedbackItem[]> => {
  const path = 'feedback';
  try {
    const q = query(collection(db, path), where('userId', '==', userId));
    const snapshot = await getDocs(q);
    return snapshot.docs
      .map(mapFeedbackDoc)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
};

export const getAllFeedback = async (): Promise<FeedbackItem[]> => {
  const path = 'feedback';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(mapFeedbackDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
};

export const updateFeedbackAdmin = async (
  feedbackId: string,
  updates: { status: FeedbackStatus; adminReply: string }
): Promise<void> => {
  const path = `feedback/${feedbackId}`;
  try {
    await updateDoc(doc(db, 'feedback', feedbackId), {
      status: updates.status,
      adminReply: updates.adminReply.trim().slice(0, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
};

export const deleteFeedbackItem = async (feedbackId: string): Promise<void> => {
  const path = `feedback/${feedbackId}`;
  try {
    await deleteDoc(doc(db, 'feedback', feedbackId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
};
