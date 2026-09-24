import type { createApiClient } from '../../packages/api-client/index.ts';
import { emptyWorkspace, type Workspace } from '../platform/workspace-model.ts';
import { mergeGuestWorkspace } from './guest-workspace.ts';
import { ApiClientError } from '../../packages/api-client/index.ts';
import { isLoginResult, isSessionState } from '../../packages/contracts/validation.ts';

type CredentialMode = 'device' | 'local';
type LoginInput = { username: string; password: string; remember: boolean; fromSaved: boolean };
type LoginPorts = {
  api: Pick<ReturnType<typeof createApiClient>, 'login' | 'session'>;
  current: Workspace;
  active(): boolean;
  loadWorkspace(owner: string): Promise<Workspace | undefined>;
  // One transaction commits both the target workspace and active-owner.
  activateWorkspace(workspace: Workspace): Promise<void>;
  clearPendingLogout(): void;
  credentials: {
    save(username: string, password: string): Promise<CredentialMode>;
    forget(): Promise<void>;
  };
  publish(result: {
    workspace: Workspace;
    sessionExpiresAt?: string;
    credentialsChanged: boolean;
    saved?: CredentialMode;
  }): void;
  synchronize(issues: unknown[]): Promise<void>;
};

// Owns one login and account activation, not UI state or the synchronization run.
export async function runLogin(input: LoginInput, ports: LoginPorts): Promise<void> {
  if (!ports.active()) return;
  const login = await ports.api.login(input.username, input.password);
  if (!ports.active()) return;
  if (!isLoginResult(login)) throw new Error('登入狀態無法確認，請重試');
  const session = await ports.api.session();
  if (!ports.active()) return;
  if (!isSessionState(session) || !session.authenticated || !session.profileId)
    throw new Error('登入狀態無法確認，請重試');
  if (session.profileId !== login.profileId)
    throw new ApiClientError(
      'ACCOUNT_CHANGED',
      '登入帳號已變更，未合併或保存資料。請重新登入要使用的帳號。',
    );
  ports.clearPendingLogout();
  const owner = session.profileId;
  const account =
    owner === ports.current.owner
      ? ports.current
      : (await ports.loadWorkspace(owner)) || emptyWorkspace(owner);
  if (!ports.active()) return;
  if (account.owner !== owner) throw new Error('工作區帳號不符，未保存資料');
  const workspace =
    ports.current.owner === 'local' ? mergeGuestWorkspace(account, ports.current) : account;
  await ports.activateWorkspace(workspace);
  if (!ports.active()) return;

  const issues: unknown[] = [];
  let saved: CredentialMode | undefined;
  let credentialsChanged = false;
  if (!input.fromSaved) {
    try {
      if (input.remember) saved = await ports.credentials.save(input.username, input.password);
      else await ports.credentials.forget();
      credentialsChanged = true;
    } catch (error) {
      // Credential storage is optional; a cancelled device prompt never triggers fallback.
      issues.push(error);
    }
  }
  if (!ports.active()) return;
  ports.publish({
    workspace,
    sessionExpiresAt: session.sessionExpiresAt,
    credentialsChanged,
    saved,
  });
  await ports.synchronize(issues);
}
