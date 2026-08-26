export const TASK_STATUS = {
  proposed: { text: "待规划", color: "default" },
  assigned: { text: "待接单", color: "warning" },
  accepted: { text: "待开始", color: "processing" },
  in_progress: { text: "进行中", color: "processing" },
  blocked: { text: "已阻塞", color: "error" },
  submitted: { text: "待验收", color: "warning" },
  completed: { text: "已完成", color: "success" },
  rejected: { text: "已驳回", color: "error" },
  cancelled: { text: "已取消", color: "default" },
};

export const FLOW_STATUS = {
  draft: { text: "待确认", color: "warning" },
  approved: { text: "已确认", color: "processing" },
  active: { text: "进行中", color: "processing" },
  completed: { text: "已完成", color: "success" },
  cancelled: { text: "已取消", color: "default" },
};

export const PLANNING_STATUS = {
  queued: { text: "等待生成", color: "default", step: 0 },
  claimed: { text: "正在生成", color: "processing", step: 1 },
  planned: { text: "方案已生成", color: "success", step: 2 },
  failed: { text: "生成失败", color: "error", step: 1 },
};

export function taskStatus(status) {
  return TASK_STATUS[status] || { text: status || "未知", color: "default" };
}

export function flowStatus(status) {
  return FLOW_STATUS[status] || { text: status || "未知", color: "default" };
}

export function planningStatus(status) {
  return PLANNING_STATUS[status] || { text: status || "未知", color: "default", step: 0 };
}

export function flowProgress(flow) {
  const tasks = flow.tasks || [];
  if (tasks.length === 0) return { completed: 0, total: 0, percent: 0 };
  const completed = tasks.filter((task) => task.status === "completed").length;
  return { completed, total: tasks.length, percent: Math.round((completed / tasks.length) * 100) };
}
