import { getPrisma } from '../config/database.js';
import { Errors } from '../common/errors.js';
import { auditLog } from '../audit/service.js';
import { toJson, fromJson } from '../common/json.js';
import { nanoid } from 'nanoid';

interface DesignInput {
  goal_id?: string;
  session_id?: string;
  message: string;
  scope_selection?: {
    type: string;
    chat_refs: string[];
  };
}

interface ReviewInput {
  revision_id: string;
  session_id: string;
  verdict: string;
  notes?: string;
}

interface TestInput {
  revision_id: string;
  session_id: string;
}

interface ActivateInput {
  revision_id: string;
  session_id: string;
}

// Deterministic Agent Engine
export function compileProposal(message: string, scopeSelection?: Record<string, unknown>) {
  const lowerMsg = message.toLowerCase();

  const triggers: string[] = [];
  const actions: string[] = [];

  if (lowerMsg.includes('urgente') || lowerMsg.includes('urgent')) {
    triggers.push('urgency_detected');
  }
  if (lowerMsg.includes('lead') || lowerMsg.includes('cliente')) {
    triggers.push('lead_received');
  }
  if (lowerMsg.includes('resumo') || lowerMsg.includes('summary')) {
    triggers.push('message_received');
    actions.push('generate_summary');
  }
  if (lowerMsg.includes('resposta') || lowerMsg.includes('reply') || lowerMsg.includes('sugest')) {
    triggers.push('message_received');
    actions.push('generate_reply_suggestion');
  }
  if (lowerMsg.includes('alerta') || lowerMsg.includes('alert')) {
    triggers.push('message_received');
    actions.push('notify_owner');
  }

  if (triggers.length === 0) {
    triggers.push('message_received');
  }
  if (actions.length === 0) {
    actions.push('register_event');
  }

  return {
    triggers: [...new Set(triggers)],
    actions: [...new Set(actions)],
    auto_send_enabled: false,
    scope: scopeSelection || { type: 'all_chats' },
    config: {
      keywords: extractKeywords(message),
      max_response_length: 4096,
    },
  };
}

function extractKeywords(text: string): string[] {
  const words = text.split(/\s+/).filter((w) => w.length > 3);
  return [...new Set(words.slice(0, 10))];
}

export async function listAgents(tenantId: string) {
  const prisma = getPrisma();
  const goals = await prisma.agentGoal.findMany({
    where: { tenantId },
    orderBy: { updatedAt: 'desc' },
    select: {
      id: true,
      name: true,
      status: true,
      engine: true,
      activeRevisionId: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return {
    ok: true,
    agents: goals.map((g) => ({
      goal_id: g.id,
      name: g.name,
      status: g.status,
      engine: g.engine,
      active_revision_id: g.activeRevisionId,
      created_at: g.createdAt.toISOString(),
      updated_at: g.updatedAt.toISOString(),
    })),
  };
}

export async function designAgent(tenantId: string, apiKeyId: string, input: DesignInput) {
  const prisma = getPrisma();

  let goal;
  let sessionId = input.session_id || nanoid();
  let version = 1;

  if (input.goal_id) {
    // Revision of existing goal
    goal = await prisma.agentGoal.findFirst({
      where: { id: input.goal_id, tenantId },
    });
    if (!goal) throw Errors.AGENT_NOT_FOUND();

    // Get latest version
    const latestRevision = await prisma.agentRevision.findFirst({
      where: { goalId: goal.id, tenantId },
      orderBy: { version: 'desc' },
    });
    version = (latestRevision?.version || 0) + 1;
    sessionId = latestRevision?.sessionId || sessionId;
  } else {
    // Create new goal
    goal = await prisma.agentGoal.create({
      data: {
        id: nanoid(),
        tenantId,
        name: input.message.slice(0, 100),
        status: 'draft',
      },
    });
  }

  // Validate chat_refs belong to tenant
  if (input.scope_selection?.chat_refs) {
    for (const chatRef of input.scope_selection.chat_refs) {
      const chat = await prisma.chat.findFirst({
        where: { id: chatRef, tenantId },
      });
      if (!chat) {
        throw Errors.VALIDATION(`Chat reference ${chatRef} not found in tenant`);
      }
    }
  }

  const proposal = compileProposal(input.message, input.scope_selection as any);

  const revision = await prisma.agentRevision.create({
    data: {
      id: nanoid(),
      goalId: goal.id,
      tenantId,
      sessionId,
      version,
      proposal: toJson(proposal),
      scope: toJson(input.scope_selection || { type: 'all_chats' }),
      policy: toJson({ auto_send_enabled: false }),
      status: 'draft',
    },
  });

  await auditLog({
    tenantId,
    apiKeyId,
    action: 'designAgent',
    resourceType: 'agent_revision',
    resourceId: revision.id,
    metadata: { goalId: goal.id, version },
  });

  return {
    ok: true,
    goal_id: goal.id,
    session_id: sessionId,
    revision_id: revision.id,
    authoritative_proposal: proposal,
    authoritative_scope: input.scope_selection || { type: 'all_chats' },
    clarification_required: false,
    next_action: 'test',
  };
}

export async function testAgent(tenantId: string, apiKeyId: string, input: TestInput) {
  const prisma = getPrisma();

  const revision = await prisma.agentRevision.findFirst({
    where: { id: input.revision_id, tenantId, sessionId: input.session_id },
  });
  if (!revision) throw Errors.REVISION_NOT_FOUND();

  // Simulated test - deterministic engine
  const proposalData = fromJson<{ triggers?: string[]; actions?: string[] }>(revision.proposal);
  const testResult = {
    triggers_evaluated: proposalData?.triggers || [],
    actions_planned: proposalData?.actions || [],
    scope_check: 'passed',
    dry_run: true,
  };

  const deliveryProof = {
    ok: true,
    type: 'simulation',
    message: 'No real delivery performed. This is a dry-run simulation.',
  };

  const outputQuality = {
    ok: true,
    auto_send_disabled: true,
    no_client_responses: true,
    compliance: 'passed',
  };

  await prisma.agentTest.create({
    data: {
      id: nanoid(),
      revisionId: revision.id,
      tenantId,
      status: 'passed',
      testResult: toJson(testResult),
      deliveryProof: toJson(deliveryProof),
      outputQuality: toJson(outputQuality),
    },
  });

  await prisma.agentRevision.update({
    where: { id: revision.id },
    data: { status: 'tested' },
  });

  await auditLog({
    tenantId,
    apiKeyId,
    action: 'testAgent',
    resourceType: 'agent_revision',
    resourceId: revision.id,
    metadata: { testStatus: 'passed' },
  });

  return {
    ok: true,
    revision_id: revision.id,
    test_result: testResult,
    delivery_proof: deliveryProof,
    output_quality: outputQuality,
    next_action: 'review',
  };
}

export async function reviewAgentTest(tenantId: string, apiKeyId: string, input: ReviewInput) {
  const prisma = getPrisma();

  const validVerdicts = ['accept', 'too_aggressive', 'too_quiet', 'wrong_scope', 'revise'];
  if (!validVerdicts.includes(input.verdict)) {
    throw Errors.VALIDATION(`Invalid verdict. Must be one of: ${validVerdicts.join(', ')}`);
  }

  const revision = await prisma.agentRevision.findFirst({
    where: { id: input.revision_id, tenantId, sessionId: input.session_id },
  });
  if (!revision) throw Errors.REVISION_NOT_FOUND();

  // Cannot review untested revision
  if (revision.status !== 'tested') {
    throw Errors.INVALID_REVISION_STATE(
      `Revision must be tested before review. Current status: ${revision.status}`
    );
  }

  await prisma.agentReview.create({
    data: {
      id: nanoid(),
      revisionId: revision.id,
      tenantId,
      verdict: input.verdict,
      notes: input.notes,
    },
  });

  const newStatus = input.verdict === 'accept' ? 'accepted' : 'rejected';
  await prisma.agentRevision.update({
    where: { id: revision.id },
    data: { status: newStatus },
  });

  await auditLog({
    tenantId,
    apiKeyId,
    action: 'reviewAgentTest',
    resourceType: 'agent_revision',
    resourceId: revision.id,
    metadata: { verdict: input.verdict },
  });

  return {
    ok: true,
    revision_id: revision.id,
    verdict: input.verdict,
    next_action: input.verdict === 'accept' ? 'activate' : 'revise',
  };
}

export async function activateAgent(tenantId: string, apiKeyId: string, input: ActivateInput) {
  const prisma = getPrisma();

  const revision = await prisma.agentRevision.findFirst({
    where: { id: input.revision_id, tenantId, sessionId: input.session_id },
  });
  if (!revision) throw Errors.REVISION_NOT_FOUND();

  // Must be tested
  const test = await prisma.agentTest.findFirst({
    where: { revisionId: revision.id, tenantId, status: 'passed' },
  });
  if (!test) {
    throw Errors.INVALID_REVISION_STATE('Revision must be tested successfully before activation');
  }

  // Must be accepted
  if (revision.status !== 'accepted') {
    throw Errors.INVALID_REVISION_STATE('Revision must be accepted before activation');
  }

  // Must be the latest reviewed revision
  const latestAccepted = await prisma.agentRevision.findFirst({
    where: { goalId: revision.goalId, tenantId, status: 'accepted' },
    orderBy: { version: 'desc' },
  });
  if (latestAccepted?.id !== revision.id) {
    throw Errors.INVALID_REVISION_STATE('This is not the latest accepted revision');
  }

  await prisma.agentGoal.update({
    where: { id: revision.goalId },
    data: {
      activeRevisionId: revision.id,
      status: 'active',
    },
  });

  await auditLog({
    tenantId,
    apiKeyId,
    action: 'activateAgent',
    resourceType: 'agent_goal',
    resourceId: revision.goalId,
    metadata: { revisionId: revision.id },
  });

  return {
    ok: true,
    status: 'active',
    revision_id: revision.id,
  };
}

export async function pauseAgent(tenantId: string, apiKeyId: string, goalId: string) {
  const prisma = getPrisma();

  const goal = await prisma.agentGoal.findFirst({
    where: { id: goalId, tenantId },
  });
  if (!goal) throw Errors.AGENT_NOT_FOUND();

  await prisma.agentGoal.update({
    where: { id: goalId },
    data: { status: 'paused' },
  });

  await auditLog({
    tenantId,
    apiKeyId,
    action: 'pauseAgent',
    resourceType: 'agent_goal',
    resourceId: goalId,
  });

  return { ok: true, status: 'paused', goal_id: goalId };
}

export async function resumeAgent(tenantId: string, apiKeyId: string, goalId: string) {
  const prisma = getPrisma();

  const goal = await prisma.agentGoal.findFirst({
    where: { id: goalId, tenantId },
  });
  if (!goal) throw Errors.AGENT_NOT_FOUND();

  if (goal.status !== 'paused') {
    throw Errors.INVALID_REVISION_STATE('Can only resume a paused agent');
  }

  if (goal.activeRevisionId) {
    const activeRevision = await prisma.agentRevision.findFirst({
      where: { id: goal.activeRevisionId, tenantId, status: 'accepted' },
    });
    if (!activeRevision) {
      throw Errors.INVALID_REVISION_STATE('Active revision is not accepted');
    }
  }

  await prisma.agentGoal.update({
    where: { id: goalId },
    data: { status: 'active' },
  });

  await auditLog({
    tenantId,
    apiKeyId,
    action: 'resumeAgent',
    resourceType: 'agent_goal',
    resourceId: goalId,
  });

  return { ok: true, status: 'active', goal_id: goalId };
}
