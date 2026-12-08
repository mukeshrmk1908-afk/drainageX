import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  collection,
  query,
  where,
  limit,
  getDocs,
  setDoc,
  deleteDoc,
  serverTimestamp,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { DrainageNetwork, SimulationRecord } from './types/drainage';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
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
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  const user = result.user;
  if (user && user.emailVerified) {
    const profilePath = `users/${user.uid}`;
    try {
      await setDoc(
        doc(db, 'users', user.uid),
        {
          uid: user.uid,
          displayName: (user.displayName || 'DrainageX Engineer').slice(0, 120),
          email: (user.email || 'engineer@drainagex.local').slice(0, 200),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: false }
      ).catch(async () => {
        await setDoc(
          doc(db, 'users', user.uid),
          {
            displayName: (user.displayName || 'DrainageX Engineer').slice(0, 120),
            email: (user.email || 'engineer@drainagex.local').slice(0, 200),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, profilePath);
    }
  }
  return user;
}

export async function signOutUser(): Promise<void> {
  await firebaseSignOut(auth);
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
  return cleaned || `item_${Date.now()}`;
}

export async function fetchUserNetworks(uid: string): Promise<DrainageNetwork[]> {
  const path = 'drainageNetworks';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const createdTs = data.createdAt as Timestamp | undefined;
      const updatedTs = data.updatedAt as Timestamp | undefined;
      return {
        id: d.id,
        name: String(data.name || 'Untitled Network'),
        cityName: String(data.cityName || 'Bengaluru'),
        country: String(data.country || 'India'),
        latitude: Number(data.latitude ?? 12.9716),
        longitude: Number(data.longitude ?? 77.5946),
        catchmentAreaSqM: Number(data.catchmentAreaSqM ?? 250000),
        runoffCoefficient: Number(data.runoffCoefficient ?? 0.72),
        nodes: Array.isArray(data.nodes) ? data.nodes : [],
        edges: Array.isArray(data.edges) ? data.edges : [],
        createdAt: createdTs?.toDate ? createdTs.toDate().toISOString() : new Date().toISOString(),
        updatedAt: updatedTs?.toDate ? updatedTs.toDate().toISOString() : new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveNetworkToFirestore(
  uid: string,
  network: DrainageNetwork
): Promise<string> {
  const docId = sanitizeId(network.id || `net_${Date.now()}`);
  const path = `drainageNetworks/${docId}`;
  try {
    const payload = {
      ownerId: uid,
      name: network.name.slice(0, 120) || 'Virtual Drainage Network',
      cityName: network.cityName.slice(0, 120) || 'Bengaluru',
      country: network.country.slice(0, 80) || 'India',
      latitude: Math.max(-90, Math.min(90, Number(network.latitude))),
      longitude: Math.max(-180, Math.min(180, Number(network.longitude))),
      catchmentAreaSqM: Math.max(100, Math.min(1000000000, Number(network.catchmentAreaSqM))),
      runoffCoefficient: Math.max(0.05, Math.min(1.0, Number(network.runoffCoefficient))),
      nodes: network.nodes.slice(0, 60),
      edges: network.edges.slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'drainageNetworks', docId), payload);
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteNetworkFromFirestore(networkId: string): Promise<void> {
  const docId = sanitizeId(networkId);
  const path = `drainageNetworks/${docId}`;
  try {
    await deleteDoc(doc(db, 'drainageNetworks', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchUserSimulationRecords(uid: string): Promise<SimulationRecord[]> {
  const path = 'simulationRecords';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const createdTs = data.createdAt as Timestamp | undefined;
      return {
        id: d.id,
        title: String(data.title || 'Simulation Run'),
        cityName: String(data.cityName || 'Bengaluru'),
        mode: (data.mode as SimulationRecord['mode']) || 'live-weather',
        weatherProvider: String(data.weatherProvider || 'Open-Meteo'),
        totalRainfallMm: Number(data.totalRainfallMm ?? 0),
        peakIntensityMmHr: Number(data.peakIntensityMmHr ?? 0),
        totalRunoffM3: Number(data.totalRunoffM3 ?? 0),
        peakWaterLevelM: Number(data.peakWaterLevelM ?? 0),
        overloadedCount: Number(data.overloadedCount ?? 0),
        blockedCount: Number(data.blockedCount ?? 0),
        summaryNote: String(data.summaryNote || ''),
        createdAt: createdTs?.toDate ? createdTs.toDate().toISOString() : new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveSimulationRecordToFirestore(
  uid: string,
  record: Omit<SimulationRecord, 'id' | 'createdAt'>
): Promise<string> {
  const docId = sanitizeId(`sim_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const path = `simulationRecords/${docId}`;
  try {
    await setDoc(doc(db, 'simulationRecords', docId), {
      ownerId: uid,
      title: record.title.slice(0, 140) || 'Simulation Experiment',
      cityName: record.cityName.slice(0, 120),
      mode: record.mode,
      weatherProvider: record.weatherProvider.slice(0, 80),
      totalRainfallMm: Math.max(0, Number(record.totalRainfallMm)),
      peakIntensityMmHr: Math.max(0, Number(record.peakIntensityMmHr)),
      totalRunoffM3: Math.max(0, Number(record.totalRunoffM3)),
      peakWaterLevelM: Math.max(0, Number(record.peakWaterLevelM)),
      overloadedCount: Math.max(0, Number(record.overloadedCount)),
      blockedCount: Math.max(0, Number(record.blockedCount)),
      summaryNote: record.summaryNote.slice(0, 500),
      createdAt: serverTimestamp(),
    });
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteSimulationRecordFromFirestore(recordId: string): Promise<void> {
  const docId = sanitizeId(recordId);
  const path = `simulationRecords/${docId}`;
  try {
    await deleteDoc(doc(db, 'simulationRecords', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
