import type { createApiClient } from '../../packages/api-client/index.ts';
import { emptyWorkspace, type Workspace } from '../platform/workspace-model.ts';
import { mergeGuestWorkspace } from './guest-workspace.ts';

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
  await ports.api.login(input.username, input.password);
  if (!ports.active()) return;
  ports.clearPendingLogout();
  const session = await ports.api.session();
  if (!ports.active()) return;
  if (!session.authenticated || !session.profileId || session.profileId === 'local')
    throw new Error('登入狀態無法確認，請重試');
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
