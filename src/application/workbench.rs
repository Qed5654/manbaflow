use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::{FlightLease, FlowMessage, OrganizationRole, Principal, StagedArtifact, Task};

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct UiCapabilities {
    pub can_create_demand: bool,
    pub can_view_all_flows: bool,
    pub can_manage_system: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct IdentityContext {
    pub principal: Principal,
    pub roles: Vec<OrganizationRole>,
    pub capabilities: UiCapabilities,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum WorkbenchPriority {
    Critical,
    High,
    Normal,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum WorkbenchItemKind {
    Planning,
    PlanApproval,
    Task,
    Acceptance,
    Attention,
    Message,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum WorkbenchActionKind {
    ViewPlanning,
    ApproveFlow,
    AcceptTask,
    StartTask,
    SubmitTask,
    CompleteTask,
    RequestTaskRevision,
    AcknowledgeMessage,
    ViewFlow,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct WorkbenchAction {
    pub kind: WorkbenchActionKind,
    pub label: String,
    pub primary: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct WorkbenchItem {
    pub id: String,
    pub kind: WorkbenchItemKind,
    pub priority: WorkbenchPriority,
    pub title: String,
    pub description: String,
    pub flow_id: String,
    pub flow_title: String,
    pub task: Option<Task>,
    pub message: Option<FlowMessage>,
    pub actions: Vec<WorkbenchAction>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct WorkbenchCounts {
    pub total: usize,
    pub urgent: usize,
    pub tasks: usize,
    pub approvals: usize,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct WorkbenchSnapshot {
    pub generated_at: DateTime<Utc>,
    pub counts: WorkbenchCounts,
    pub items: Vec<WorkbenchItem>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct FlightDelivery {
    pub lease: FlightLease,
    pub artifacts: Vec<StagedArtifact>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct FlowDeliverySnapshot {
    pub flow_id: String,
    pub flights: Vec<FlightDelivery>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct SetupReadiness {
    pub active_repository_count: usize,
    pub active_agent_count: usize,
    pub credentialed_agent_count: usize,
    pub model_provider_configured: bool,
}
