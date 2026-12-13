// /admin/agents: Agent Console (docs/09 §7, doc 06, D20). Guard: AdminGuard (signed out -> log in, role
// loading -> skeleton, not admin, admin without Google -> auth.admin.needsGoogle, D23). The functions are
// the real gate; this page only follows them. Data: GET /api/agent-list with the session access token.
import { useEffect, useState } from 'preact/hooks';
import { AdminGuard } from '../../../components/Guards';
import { Page } from '../../../components/Page';
import { RetryButton, StateBox } from '../../../components/States';
import { useOnline } from '../../../components/online';
import { useSession } from '../../../lib/auth';
import { t, useLang } from '../../../lib/i18n';
import { AgentCard, AgentCardSkeletons } from './AgentCard';
import { ChatPanel, CHAT_OFF_ID } from './ChatPanel';
import { DeploysPanel } from './DeploysPanel';
import { ProposalsPanel, APPROVE_OFF_ID } from './ProposalsPanel';
import { fetchAgentList, type AgentListData } from './api';

function Console() {
  useLang();
  const online = useOnline();
  const { session } = useSession();
  const token = session?.access_token ?? '';
  const [data, setData] = useState<AgentListData | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [chatForcedOff, setChatForcedOff] = useState(false);

  useEffect(() => {
    if (!token || !online) return;
    const ctrl = new AbortController();
    setFailed(false);
    fetchAgentList(token, ctrl.signal).then(setData, () => !ctrl.signal.aborted && setFailed(true));
    return () => ctrl.abort();
  }, [token, online, attempt]);

  const title = t('console.title');
  if (!online && !data) return <Page title={title}><StateBox kind="offline" body={t('console.offline')} /></Page>;
  if (failed && !data) {
    return (
      <Page title={title}>
        <StateBox kind="error" title={t('console.error')}>
          <RetryButton onClick={() => setAttempt((n) => n + 1)} />
        </StateBox>
      </Page>
    );
  }
  if (!data) {
    return (
      <Page title={title}>
        <p role="status" class="muted">{t('common.loading')}</p>
        <div class="skeleton skeleton--line" aria-hidden="true" />
        <AgentCardSkeletons />
      </Page>
    );
  }

  const chatOn = data.features.chat && !chatForcedOff;
  const approveOn = data.features.approve;
  const budgetOk = !!data.deploys && data.deploys.used < data.deploys.stop_at && !data.deploys.credits_over_80;
  return (
    <Page title={title}>
      <div class="stack">
        {!chatOn && (
          <p class="banner banner--off" id={CHAT_OFF_ID}>
            {t('console.chatOff')}
          </p>
        )}
        {!approveOn && (
          <p class="banner banner--off" id={APPROVE_OFF_ID}>
            {t('console.approveOff')}
          </p>
        )}
        <DeploysPanel deploys={data.deploys} reasonId={approveOn ? APPROVE_OFF_ID : undefined} />
        <section class="stack" aria-labelledby="team-title">
          <h2 class="title" id="team-title">
            {t('console.agents.title')}
          </h2>
          <p class="muted">{t('console.agents.count', { count: data.agents.length })}</p>
          <ul class="stack" role="list">
            {data.agents.map((a) => (
              <AgentCard key={a.id} agent={a} />
            ))}
          </ul>
        </section>
        <ChatPanel agents={data.agents} enabled={chatOn} token={token} onDisabled={() => setChatForcedOff(true)} />
        <ProposalsPanel approveEnabled={approveOn} budgetOk={budgetOk} />
      </div>
    </Page>
  );
}

export default function AdminAgents() {
  return (
    <AdminGuard>
      <Console />
    </AdminGuard>
  );
}
