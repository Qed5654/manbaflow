use std::collections::BTreeSet;

use chrono::Utc;

use super::RelayApp;
use super::authority::{Permission, role_allows};
use crate::domain::{FlowStatus, PlanningStatus, PrincipalKind, TaskStatus};
use crate::error::Result;
use crate::workbench::{
    FlightDelivery, FlowDeliverySnapshot, IdentityContext, SetupReadiness, UiCapabilities,
    WorkbenchAction, WorkbenchActionKind, WorkbenchCounts, WorkbenchItem, WorkbenchItemKind,
    WorkbenchPriority, WorkbenchSnapshot,
};

impl RelayApp {
    pub fn identity_context(&self, actor: &str) -> Result<IdentityContext> {
        let principal = self.state.principal(actor)?.clone();
        let roles = self.state.roles_for(&principal.id);
        let allows = |permission| {
            roles
                .iter()
                .copied()
                .any(|role| role_allows(role, permission))
        };
        let capabilities = UiCapabilities {
            can_create_demand: allows(Permission::DemandCreate),
            can_view_all_flows: allows(Permission::DashboardRead),
            can_manage_system: allows(Permission::PrincipalManage)
                || allows(Permission::OrganizationManage)
                || allows(Permission::NotificationManage),
        };
        Ok(IdentityContext {
            principal,
            roles,
            capabilities,
        })
    }

    pub fn workbench(&self, actor: &str) -> Result<WorkbenchSnapshot> {
        let context = self.identity_context(actor)?;
        let principal = &context.principal;
        let mut items = Vec::new();
        let mut included_tasks = BTreeSet::new();
        let replanning_flows = self
            .state
            .planning_requests
            .values()
            .filter(|request| {
                matches!(
                    request.status,
                    PlanningStatus::Queued | PlanningStatus::Claimed
                )
            })
            .map(|request| request.flow_id.as_str())
            .collect::<BTreeSet<_>>();

        for request in self.state.planning_requests.values().filter(|request| {
            request.requester == principal.id || request.requester == principal.name
        }) {
            let (priority, description) = match request.status {
                PlanningStatus::Queued => (
                    WorkbenchPriority::Normal,
                    "需求已进入队列，等待执行器生成方案".into(),
                ),
                PlanningStatus::Claimed => (
                    WorkbenchPriority::Normal,
                    "执行器正在生成方案，完成后会出现在待确认事项中".into(),
                ),
                PlanningStatus::Failed => (
                    WorkbenchPriority::Critical,
                    request
                        .error
                        .clone()
                        .unwrap_or_else(|| "方案生成失败".into()),
                ),
                PlanningStatus::Planned => continue,
            };
            items.push(WorkbenchItem {
                id: format!("planning:{}", request.id),
                kind: WorkbenchItemKind::Planning,
                priority,
                title: request.demand.summary.clone(),
                description,
                flow_id: request.flow_id.clone(),
                flow_title: request.demand.summary.clone(),
                task: None,
                message: None,
                actions: vec![action(
                    WorkbenchActionKind::ViewPlanning,
                    "查看生成进度",
                    request.status == PlanningStatus::Failed,
                )],
            });
        }

        for (flow, task) in self.inbox(&principal.id)? {
            included_tasks.insert(task.id.clone());
            let requester =
                flow.demand.requester == principal.id || flow.demand.requester == principal.name;
            let mut actions = task_actions(&task.status, requester);
            actions.push(action(WorkbenchActionKind::ViewFlow, "查看详情", false));
            let (priority, description) = match task.status {
                TaskStatus::Blocked => (
                    WorkbenchPriority::Critical,
                    task.blocker
                        .clone()
                        .unwrap_or_else(|| "任务已阻塞，等待处理".into()),
                ),
                TaskStatus::Submitted if requester => {
                    (WorkbenchPriority::High, "交付已提交，等待你验收".into())
                }
                TaskStatus::InProgress if task.review_feedback.is_some() => (
                    WorkbenchPriority::High,
                    format!(
                        "验收退回：{}",
                        task.review_feedback.as_deref().unwrap_or_default()
                    ),
                ),
                TaskStatus::Assigned => (WorkbenchPriority::High, task.description.clone()),
                _ => (WorkbenchPriority::Normal, task.description.clone()),
            };
            items.push(WorkbenchItem {
                id: format!("task:{}", task.id),
                kind: if task.status == TaskStatus::Submitted && requester {
                    WorkbenchItemKind::Acceptance
                } else {
                    WorkbenchItemKind::Task
                },
                priority,
                title: task.title.clone(),
                description,
                flow_id: flow.id.clone(),
                flow_title: flow.prd.title.clone(),
                task: Some(task.clone()),
                message: None,
                actions,
            });
        }

        for flow in self.state.flows.values().filter(|flow| {
            flow.demand.requester == principal.id || flow.demand.requester == principal.name
        }) {
            if flow.status == FlowStatus::Draft && !replanning_flows.contains(flow.id.as_str()) {
                items.push(WorkbenchItem {
                    id: format!("plan:{}", flow.id),
                    kind: WorkbenchItemKind::PlanApproval,
                    priority: WorkbenchPriority::High,
                    title: format!("确认方案：{}", flow.prd.title),
                    description: format!(
                        "方案已生成，共 {} 个任务。确认后才会向负责人派发。",
                        flow.tasks.len()
                    ),
                    flow_id: flow.id.clone(),
                    flow_title: flow.prd.title.clone(),
                    task: None,
                    message: None,
                    actions: vec![
                        action(WorkbenchActionKind::ApproveFlow, "确认并执行", true),
                        action(WorkbenchActionKind::ViewFlow, "查看方案", false),
                    ],
                });
            }
            for task in &flow.tasks {
                if included_tasks.contains(&task.id) {
                    continue;
                }
                let (kind, priority, description, actions) = match task.status {
                    TaskStatus::Submitted => (
                        WorkbenchItemKind::Acceptance,
                        WorkbenchPriority::High,
                        "交付已提交，等待你验收".into(),
                        vec![
                            action(WorkbenchActionKind::RequestTaskRevision, "退回修改", false),
                            action(WorkbenchActionKind::CompleteTask, "验收通过", true),
                            action(WorkbenchActionKind::ViewFlow, "查看交付", false),
                        ],
                    ),
                    TaskStatus::Blocked => (
                        WorkbenchItemKind::Attention,
                        WorkbenchPriority::Critical,
                        task.blocker
                            .clone()
                            .unwrap_or_else(|| "任务已阻塞，等待处理".into()),
                        vec![action(WorkbenchActionKind::ViewFlow, "查看并处理", true)],
                    ),
                    _ => continue,
                };
                included_tasks.insert(task.id.clone());
                items.push(WorkbenchItem {
                    id: format!("requester-task:{}", task.id),
                    kind,
                    priority,
                    title: task.title.clone(),
                    description,
                    flow_id: flow.id.clone(),
                    flow_title: flow.prd.title.clone(),
                    task: Some(task.clone()),
                    message: None,
                    actions,
                });
            }
        }

        for inbox_item in self.message_inbox(&principal.id, false)? {
            if !inbox_item.needs_acknowledgement() {
                continue;
            }
            let message = inbox_item.message;
            let flow_title = self
                .state
                .flows
                .get(&message.flow_id)
                .map(|flow| flow.prd.title.clone())
                .unwrap_or_else(|| message.flow_id.clone());
            items.push(WorkbenchItem {
                id: format!("message:{}", message.id),
                kind: WorkbenchItemKind::Message,
                priority: WorkbenchPriority::High,
                title: format!("{} 要求你确认", message.sender_name),
                description: message.body.clone(),
                flow_id: message.flow_id.clone(),
                flow_title,
                task: None,
                message: Some(message),
                actions: vec![
                    action(WorkbenchActionKind::AcknowledgeMessage, "确认收到", true),
                    action(WorkbenchActionKind::ViewFlow, "查看上下文", false),
                ],
            });
        }

        items.sort_by(|left, right| {
            left.priority
                .cmp(&right.priority)
                .then_with(|| left.id.cmp(&right.id))
        });
        let counts = WorkbenchCounts {
            total: items.len(),
            urgent: items
                .iter()
                .filter(|item| item.priority == WorkbenchPriority::Critical)
                .count(),
            tasks: items
                .iter()
                .filter(|item| item.kind == WorkbenchItemKind::Task)
                .count(),
            approvals: items
                .iter()
                .filter(|item| {
                    matches!(
                        item.kind,
                        WorkbenchItemKind::PlanApproval | WorkbenchItemKind::Acceptance
                    )
                })
                .count(),
        };
        Ok(WorkbenchSnapshot {
            generated_at: Utc::now(),
            counts,
            items,
        })
    }

    pub fn flow_delivery_snapshot(
        &self,
        flow_id: &str,
        actor: &str,
    ) -> Result<FlowDeliverySnapshot> {
        self.authorize_flow_read(flow_id, actor)?;
        let mut flights = self
            .state
            .flight_leases
            .values()
            .filter(|lease| lease.flow_id == flow_id)
            .map(|lease| {
                let mut artifacts = self
                    .state
                    .staged_artifacts
                    .values()
                    .filter(|artifact| artifact.flight_lease_id == lease.id)
                    .cloned()
                    .collect::<Vec<_>>();
                artifacts.sort_by(|left, right| left.path.cmp(&right.path));
                FlightDelivery {
                    lease: lease.clone(),
                    artifacts,
                }
            })
            .collect::<Vec<_>>();
        flights.sort_by_key(|delivery| std::cmp::Reverse(delivery.lease.issued_at));
        Ok(FlowDeliverySnapshot {
            flow_id: flow_id.to_string(),
            flights,
        })
    }

    pub fn setup_readiness(&self, actor: &str) -> Result<SetupReadiness> {
        let principal = self.state.principal(actor)?;
        let active_agents = self
            .state
            .principals
            .values()
            .filter(|candidate| candidate.kind == PrincipalKind::Agent && candidate.active)
            .collect::<Vec<_>>();
        let credentialed_agent_count = active_agents
            .iter()
            .filter(|agent| {
                self.state
                    .credentials
                    .values()
                    .any(|credential| credential.principal_id == agent.id && credential.is_active())
            })
            .count();
        Ok(SetupReadiness {
            active_repository_count: self
                .state
                .repositories
                .values()
                .filter(|repository| repository.active)
                .count(),
            active_agent_count: active_agents.len(),
            credentialed_agent_count,
            model_provider_configured: self.provider_credential(&principal.id)?.is_some(),
        })
    }
}

fn task_actions(status: &TaskStatus, requester: bool) -> Vec<WorkbenchAction> {
    match status {
        TaskStatus::Assigned => vec![action(WorkbenchActionKind::AcceptTask, "接单", true)],
        TaskStatus::Accepted => vec![action(WorkbenchActionKind::StartTask, "开始处理", true)],
        TaskStatus::Blocked => vec![action(WorkbenchActionKind::StartTask, "恢复处理", true)],
        TaskStatus::InProgress => vec![action(WorkbenchActionKind::SubmitTask, "提交验收", true)],
        TaskStatus::Submitted if requester => vec![
            action(WorkbenchActionKind::RequestTaskRevision, "退回修改", false),
            action(WorkbenchActionKind::CompleteTask, "验收通过", true),
        ],
        _ => Vec::new(),
    }
}

fn action(kind: WorkbenchActionKind, label: &str, primary: bool) -> WorkbenchAction {
    WorkbenchAction {
        kind,
        label: label.into(),
        primary,
    }
}
