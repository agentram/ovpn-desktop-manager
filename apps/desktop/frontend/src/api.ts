import type { CoreProfile } from './desk/profileModel';
export interface Server { proxyPreset?: string; backends?: {serverId: string; enabled: boolean; priority: number}[]; id: string; name: string; role: string; country?: string; enabled: boolean; primaryProfile: string; profiles: string[]; xrayVersion: string; runtime: string; hasDomain?: boolean; delivery?: boolean; subscription?: SubscriptionState; deploy?: DeployState; lastDeployAt?: string; deployed?: DeployedProfiles; profileOptions?: ProfileOption[] }
/** What the server runs since its last deploy; the profiles of a server are what the next one brings. */
export interface DeployedProfiles { known: boolean; primaryProfile?: string; profiles: DeployedProfile[] }
export interface DeployedProfile { name: string; port: number; network: string }
/** What stands in the way of each change of a profile, by the rules of Core. */
export interface ProfileOption { name: string; needsRelease?: string; enable: ProfileReason[]; disable: ProfileReason[]; makeDefault: ProfileReason[] }
export interface ProfileReason { code: string; params?: Record<string, string>; blocks: boolean; text: string }
/** Managed-subscription publication of a server (Core 1.17.0+). */
export type SubscriptionState = 'off' | 'pending' | 'published';
/** Whether saved server settings wait for a deploy (Core 1.17.0+). */
export type DeployState = 'never' | 'unknown' | 'current' | 'pending';
export interface ServerPage { items: Server[]; nextCursor?: string }
export interface User { missingNodes?: number; nodeIds?: string[]; username: string; configuredNodes: number; enabledNodes: number; eligibleNodes: number; disabledNodes: number; expiredNodes: number; blockedNodes: number; earliestExpiry?: string; quotaMinBytes: number; quotaMaxBytes: number; defaultQuotaNodes?: number; unmeteredNodes?: number; policyDiff: boolean; identityConflict: boolean }
export interface UserPage { items: User[]; nextCursor?: string }
export interface CheckUserPage { items: string[]; nextCursor?: string }

async function invoke<T>(method: string, ...args: unknown[]): Promise<T> {
  const runtime = await import('@wailsio/runtime');
  return runtime.Call.ByName(`main.DeskService.${method}`, ...args) as Promise<T>;
}
export const backend = {
  appVersion: () => invoke<string>('AppVersion'),
  hello: () => invoke<{protocolVersion: number; engineVersion: string}>('Hello'),
  servers: (cursor = '') => invoke<ServerPage>('Servers', cursor),
  users: (cursor = '') => invoke<UserPage>('Users', cursor),
  connectionProfiles: (enabled: string[]) => invoke<CoreProfile[]>('ConnectionProfiles', enabled),
  checkUsers: (serverId: string, cursor = '') => invoke<CheckUserPage>('CheckUsers', serverId, cursor),
};

export interface ObservationTarget {serverId:string;username:string;profile:string}
export interface ObservationPolicy {id:string;name:string;engine:string;targets:ObservationTarget[];intervalSeconds:number;maxChecksPerDay:number;enabled:boolean;trafficConfirmed:boolean}
export interface Observation {id:number;jobId:string;target:ObservationTarget;source:string;engineVersion:string;revision:string;outcome:string;failureClass?:string;code?:string;statusCode?:number;durationMs:number;ttfbMs:number;bytes:number;measuredAt:string;sessionId:string;fresh:boolean;freshForSeconds:number;unverified:string[]}
export interface ObservationJob {id:string;kind:string;engine:string;policyId?:string;state:string;code?:string;total:number;completed:number;startedAt:string;finishedAt?:string}
export interface ObservationTool {engine:string;version:string;configured:boolean}
export interface ObserverSnapshot {running:boolean;owner:string;sessionId:string;heartbeat?:string;previousHeartbeat?:string;policies:ObservationPolicy[];tools:ObservationTool[];jobs:ObservationJob[];latest:Observation[];history:Observation[];retainedSamples:number;historyLimit:number}
export const observerBackend={
 status:()=>invoke<ObserverSnapshot>('ObserverStatus'),
 install:(engine:string)=>invoke<ObservationJob>('IntegrationInstall',engine),
};
export function emptyObserver():ObserverSnapshot{return {running:false,owner:'stopped',sessionId:'',policies:[],tools:[],jobs:[],latest:[],history:[],retainedSamples:0,historyLimit:5000};}
