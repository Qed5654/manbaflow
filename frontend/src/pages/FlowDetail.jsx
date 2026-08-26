import { useEffect, useState } from "react";
import { useNavigate, useOutletContext, useParams } from "react-router-dom";
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  Col,
  Descriptions,
  Divider,
  Drawer,
  Empty,
  Form,
  Input,
  InputNumber,
  List,
  Modal,
  Row,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
} from "antd";
import {
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  EyeOutlined,
  PlusOutlined,
  ReloadOutlined,
} from "@ant-design/icons";

import { api } from "../api.js";
import Conversation from "../components/Conversation.jsx";
import { flowStatus, taskStatus } from "../presentation.js";

const FLIGHT_STATUS = {
  authorized: { text: "待领取", color: "default" },
  active: { text: "执行中", color: "processing" },
  landed: { text: "已完成", color: "success" },
  crashed: { text: "执行失败", color: "error" },
  revoked: { text: "已撤销", color: "default" },
  expired: { text: "已过期", color: "warning" },
};

function externalLink(value) {
  return /^https?:\/\//i.test(value || "") ? value : null;
}

function lines(value) {
  return (value || "")
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function commaSeparated(value) {
  return (value || "")
    .split(/[,，]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function FlowDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { context } = useOutletContext();
  const { message, modal } = App.useApp();
  const [flow, setFlow] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [directory, setDirectory] = useState([]);
  const [deliveries, setDeliveries] = useState({ flights: [] });
  const [deliveryTask, setDeliveryTask] = useState(null);
  const [activeReplan, setActiveReplan] = useState(null);
  const [editingPlan, setEditingPlan] = useState(false);
  const [replanning, setReplanning] = useState(false);
  const [revisionTask, setRevisionTask] = useState(null);
  const [planner, setPlanner] = useState("claude_code");
  // 任务级操作：授权开工、转派、上报阻塞。三个都在同一个抽屉里完成，
  // 省得为每种操作各开一页。
  const [action, setAction] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [actionForm] = Form.useForm();
  const [editForm] = Form.useForm();
  const [replanForm] = Form.useForm();
  const [revisionForm] = Form.useForm();

  async function runAction(values) {
    const { task, kind } = action;
    try {
      if (kind === "start") {
        await api.authorizeFlight(task.id, {
          agent: values.agent,
          executor: values.executor,
        });
        message.success("已授权开工");
      } else if (kind === "reassign") {
        await api.reassignTask(task.id, { owner: values.owner, reason: values.reason });
        message.success("已转派");
      } else {
        await api.blockTask(task.id, { reason: values.reason });
        message.success("已上报阻塞");
      }
      setAction(null);
      actionForm.resetFields();
      load();
    } catch (err) {
      message.error(err.message);
    }
  }

  async function openAction(task, kind) {
    setAction({ task, kind });
    actionForm.resetFields();
    if (kind === "reassign") {
      setCandidates(await api.reassignCandidates(task.id).catch(() => []));
    } else if (kind === "start") {
      setCandidates(
        directory.filter(
          (principal) =>
            principal.kind === "agent" && principal.owner_id === context.principal.id,
        ),
      );
    }
  }

  async function load() {
    setError("");
    try {
      const [flowValue, principals, deliveryValue, provider, planningRequests] = await Promise.all([
        api.flow(id),
        api.principalsList().catch(() => []),
        api.flowDeliveries(id),
        api.myProvider().catch(() => null),
        api.planningRequests().catch(() => []),
      ]);
      setFlow(flowValue);
      setDirectory(principals);
      setDeliveries(deliveryValue);
      setActiveReplan(
        planningRequests
          .filter(
            (request) =>
              request.flow_id === flowValue.id && ["queued", "claimed"].includes(request.status),
          )
          .sort((left, right) => right.created_at.localeCompare(left.created_at))[0] || null,
      );
      setPlanner(
        flowValue.planner === "codex" || provider?.provider === "openai"
          ? "codex"
          : "claude_code",
      );
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, [id]);

  if (error) {
    return (
      <Alert
        type="error"
        message="需求详情加载失败"
        description={error}
        showIcon
        action={<Button onClick={load}>重试</Button>}
      />
    );
  }
  if (!flow) return <Spin />;

  const prd = flow.prd || {};
  const tasks = flow.tasks || [];
  const draft = flow.status === "draft";
  const requester =
    flow.demand?.requester === context.principal.id ||
    flow.demand?.requester === context.principal.name;
  const flowMeta = flowStatus(flow.status);

  function flightsFor(taskId) {
    return (deliveries.flights || []).filter((delivery) => delivery.lease.task_id === taskId);
  }

  function hasDelivery(task) {
    return (
      (task.evidence || []).length > 0 ||
      (task.external_artifacts || []).length > 0 ||
      flightsFor(task.id).length > 0 ||
      ["submitted", "completed"].includes(task.status)
    );
  }

  async function requestReplan(values) {
    setBusy(true);
    try {
      const request = await api.replanFlow(flow.id, {
        guidance: values.guidance.trim(),
        planner,
      });
      message.success("已提交调整，开始生成新方案");
      setReplanning(false);
      replanForm.resetFields();
      navigate(`/planning/${request.id}`);
    } catch (err) {
      message.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  function openPlanEditor() {
    const keyById = Object.fromEntries(tasks.map((task) => [task.id, task.key]));
    editForm.setFieldsValue({
      title: prd.title,
      summary: prd.summary,
      goals: (prd.goals || []).join("\n"),
      non_goals: (prd.non_goals || []).join("\n"),
      acceptance_criteria: (prd.acceptance_criteria || []).join("\n"),
      tasks: tasks.map((task) => ({
        key: task.key,
        title: task.title,
        description: task.description,
        required_capabilities: (task.required_capabilities || []).join(", "),
        depends_on: (task.depends_on || [])
          .map((dependency) => keyById[dependency] || dependency)
          .join(", "),
        effort_hours: task.estimate?.effort_hours || 1,
        requires_human: Boolean(task.requires_human),
        acceptance_criteria: (task.acceptance_criteria || []).join("\n"),
      })),
    });
    setEditingPlan(true);
  }

  async function savePlan(values) {
    setBusy(true);
    try {
      await api.updateDraft(flow.id, {
        plan: {
          prd: {
            title: values.title.trim(),
            summary: values.summary.trim(),
            goals: lines(values.goals),
            non_goals: lines(values.non_goals),
            acceptance_criteria: lines(values.acceptance_criteria),
          },
          tasks: values.tasks.map((task) => ({
            key: task.key.trim(),
            title: task.title.trim(),
            description: task.description.trim(),
            required_capabilities: commaSeparated(task.required_capabilities),
            depends_on: commaSeparated(task.depends_on),
            effort_hours: task.effort_hours,
            requires_human: Boolean(task.requires_human),
            acceptance_criteria: lines(task.acceptance_criteria),
          })),
        },
      });
      message.success("方案已保存并重新排期");
      setEditingPlan(false);
      await load();
    } catch (err) {
      message.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function requestDeliveryRevision(values) {
    setBusy(true);
    try {
      await api.requestTaskRevision(revisionTask.id, { feedback: values.feedback.trim() });
      message.success("已退回负责人修改");
      setRevisionTask(null);
      setDeliveryTask(null);
      revisionForm.resetFields();
      await load();
    } catch (err) {
      message.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function acceptDelivery(task) {
    setBusy(true);
    try {
      await api.completeTask(task.id);
      message.success("验收已通过");
      setDeliveryTask(null);
      await load();
    } catch (err) {
      message.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  function confirmDeliveryAcceptance(task) {
    modal.confirm({
      title: "确认交付符合验收标准？",
      content: "通过后任务将标记为已完成，请先确认交付物与验收标准一致。",
      okText: "验收通过",
      cancelText: "继续检查",
      onOk: () => acceptDelivery(task),
    });
  }

  async function downloadArtifact(artifact) {
    try {
      const blob = await api.artifactContent(artifact.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = artifact.path.split("/").pop() || "artifact";
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      message.error(err.message);
    }
  }

  function isTaskActor(task) {
    const assignment = task.assignment;
    if (!assignment) return false;
    const owner = directory.find((principal) => principal.id === assignment.owner?.id);
    return (
      assignment.owner?.id === context.principal.id ||
      (assignment.owner?.kind === "team" && assignment.owner?.id === context.principal.team_id) ||
      (assignment.copilots || []).some((copilot) => copilot.id === context.principal.id) ||
      context.principal.owner_id === assignment.owner?.id ||
      owner?.owner_id === context.principal.id
    );
  }

  return (
    <div className="page-shell">
      <Space align="baseline" style={{ justifyContent: "space-between", width: "100%" }}>
        <div>
          <Typography.Title level={4} style={{ marginTop: 0, marginBottom: 4 }}>
            {prd.title || flow.demand?.summary}
          </Typography.Title>
          <Typography.Text type="secondary">
            提出人 {flow.demand?.requester} · {tasks.length} 个任务 · <Tag color={flowMeta.color}>{flowMeta.text}</Tag>
          </Typography.Text>
        </div>
        {draft && requester && activeReplan && (
          <Button onClick={() => navigate(`/planning/${activeReplan.id}`)}>查看调整进度</Button>
        )}
        {draft && requester && !activeReplan && (
          <Space wrap>
            <Button icon={<EditOutlined />} onClick={openPlanEditor}>
              编辑方案
            </Button>
            <Button icon={<ReloadOutlined />} onClick={() => setReplanning(true)}>
              重新生成
            </Button>
            <Button
              type="primary"
              loading={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api.approveFlow(flow.id);
                  message.success("已确认，进入执行");
                  load();
                } catch (err) {
                  message.error(err.message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              确认并执行
            </Button>
          </Space>
        )}
      </Space>

      <Card size="small" title="需求说明" style={{ marginTop: 16 }}>
        <Typography.Paragraph style={{ marginBottom: 12 }}>{prd.summary}</Typography.Paragraph>
        <Row gutter={16}>
          <Col xs={24} md={8}>
            <Typography.Text strong>目标</Typography.Text>
            <List
              size="small"
              dataSource={prd.goals || []}
              locale={{ emptyText: "未列出" }}
              renderItem={(item) => <List.Item>{item}</List.Item>}
            />
          </Col>
          <Col xs={24} md={8}>
            <Typography.Text strong>不做什么</Typography.Text>
            <List
              size="small"
              dataSource={prd.non_goals || []}
              locale={{ emptyText: "未列出" }}
              renderItem={(item) => <List.Item>{item}</List.Item>}
            />
          </Col>
          <Col xs={24} md={8}>
            <Typography.Text strong>验收标准</Typography.Text>
            <List
              size="small"
              dataSource={prd.acceptance_criteria || []}
              locale={{ emptyText: "未列出" }}
              renderItem={(item) => <List.Item>{item}</List.Item>}
            />
          </Col>
        </Row>
      </Card>

      <Card size="small" title="任务拆解" style={{ marginTop: 16 }}>
        <Table
          rowKey="id"
          size="middle"
          dataSource={tasks}
          pagination={false}
          tableLayout="fixed"
          scroll={{ x: 1000 }}
          expandable={{
            // 目标和验收标准是审阅方案时真正要看的东西，但放进列里会把表格撑爆。
            expandedRowRender: (task) => (
              <Space direction="vertical" size={12} style={{ width: "100%" }}>
                {task.review_feedback && (
                  <Alert
                    type="warning"
                    showIcon
                    message="验收修改意见"
                    description={task.review_feedback}
                  />
                )}
                <Descriptions size="small" column={1} style={{ margin: 0 }}>
                  <Descriptions.Item label="任务说明">{task.description || "—"}</Descriptions.Item>
                  <Descriptions.Item label="验收标准">
                    {(task.acceptance_criteria || []).join("；") || "—"}
                  </Descriptions.Item>
                  <Descriptions.Item label="依赖">
                    {(task.depends_on || [])
                      .map((dependency) =>
                        tasks.find(
                          (candidate) =>
                            candidate.id === dependency || candidate.key === dependency,
                        )?.title || dependency,
                      )
                      .join("、") || "无"}
                  </Descriptions.Item>
                </Descriptions>
                {hasDelivery(task) && (
                  <Button
                    size="small"
                    icon={<EyeOutlined />}
                    onClick={() => setDeliveryTask(task)}
                  >
                    查看交付与执行记录
                  </Button>
                )}
              </Space>
            ),
          }}
          columns={[
            { title: "任务", dataIndex: "title", ellipsis: true },
            {
              title: "负责人",
              width: 160,
              render: (_, task) =>
                task.assignment?.owner?.name || <Tag color="warning">待分配</Tag>,
            },
            {
              title: "能力",
              width: 180,
              ellipsis: true,
              render: (_, task) => (task.required_capabilities || []).join("、") || "—",
            },
            {
              title: "工时",
              width: 90,
              align: "right",
              render: (_, task) =>
                task.estimate?.effort_hours ? `${task.estimate.effort_hours}h` : "—",
            },
            {
              title: "状态",
              width: 110,
              dataIndex: "status",
              render: (status) => {
                const meta = taskStatus(status);
                return <Tag color={meta.color}>{meta.text}</Tag>;
              },
            },
            {
              title: "",
              width: 290,
              align: "right",
              render: (_, task) => {
                const actor = isTaskActor(task);
                const terminal = ["completed", "rejected", "cancelled"].includes(task.status);
                const canLaunch =
                  actor && !draft && ["accepted", "in_progress", "blocked"].includes(task.status);
                const canReassign = (actor || requester) && !draft && !terminal;
                const canBlock = actor && task.status === "in_progress";
                const inspect = hasDelivery(task);
                if (!canLaunch && !canReassign && !canBlock && !inspect) return "—";
                return (
                  <Space size={4} wrap>
                    {inspect && (
                      <Button
                        size="small"
                        icon={<EyeOutlined />}
                        onClick={() => setDeliveryTask(task)}
                      >
                        交付
                      </Button>
                    )}
                    {canLaunch && (
                      <Button size="small" type="primary" onClick={() => openAction(task, "start")}>
                        交给 Agent
                      </Button>
                    )}
                    {canReassign && (
                      <Button size="small" onClick={() => openAction(task, "reassign")}>转派</Button>
                    )}
                    {canBlock && (
                      <Button size="small" danger onClick={() => openAction(task, "block")}>
                        上报阻塞
                      </Button>
                    )}
                  </Space>
                );
              },
            },
          ]}
        />
      </Card>

      <Conversation flowId={flow.id} tasks={tasks} onChanged={load} />

      <Drawer
        title={deliveryTask ? `交付：${deliveryTask.title}` : "交付"}
        width="min(560px, 100vw)"
        open={Boolean(deliveryTask)}
        onClose={() => setDeliveryTask(null)}
        extra={
          requester && deliveryTask?.status === "submitted" ? (
            <Space>
              <Button danger onClick={() => setRevisionTask(deliveryTask)}>退回修改</Button>
              <Button
                type="primary"
                loading={busy}
                onClick={() => confirmDeliveryAcceptance(deliveryTask)}
              >
                验收通过
              </Button>
            </Space>
          ) : null
        }
      >
        {deliveryTask && (
          <>
            {deliveryTask.review_feedback && (
              <Alert
                type="warning"
                showIcon
                message="最近一次修改意见"
                description={deliveryTask.review_feedback}
                style={{ marginBottom: 16 }}
              />
            )}
            <Typography.Title level={5}>验收标准</Typography.Title>
            <List
              size="small"
              dataSource={deliveryTask.acceptance_criteria || []}
              locale={{ emptyText: "未列出验收标准" }}
              renderItem={(item) => <List.Item>{item}</List.Item>}
            />

            <Divider />
            <Typography.Title level={5}>交付证据</Typography.Title>
            <List
              size="small"
              dataSource={deliveryTask.evidence || []}
              locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无交付证据" /> }}
              renderItem={(evidence) => (
                <List.Item>
                  <List.Item.Meta
                    title={
                      externalLink(evidence.uri) ? (
                        <a href={evidence.uri} target="_blank" rel="noreferrer">
                          {evidence.summary || evidence.uri}
                        </a>
                      ) : (
                        evidence.summary || evidence.uri
                      )
                    }
                    description={`${evidence.kind} · ${evidence.created_by}`}
                  />
                </List.Item>
              )}
            />

            {(deliveryTask.external_artifacts || []).length > 0 && (
              <>
                <Divider />
                <Typography.Title level={5}>外部产物</Typography.Title>
                <List
                  size="small"
                  dataSource={deliveryTask.external_artifacts}
                  renderItem={(artifact) => (
                    <List.Item
                      extra={
                        <Space>
                          <Tag>{artifact.status}</Tag>
                          <Tag color={artifact.verified ? "green" : "warning"}>
                            {artifact.verified ? "已验证" : "待验证"}
                          </Tag>
                        </Space>
                      }
                    >
                      <List.Item.Meta
                        title={
                          externalLink(artifact.url) ? (
                            <a href={artifact.url} target="_blank" rel="noreferrer">
                              {artifact.title}
                            </a>
                          ) : (
                            artifact.title
                          )
                        }
                        description={`${artifact.provider} · ${artifact.kind}`}
                      />
                    </List.Item>
                  )}
                />
              </>
            )}

            {flightsFor(deliveryTask.id).length > 0 && (
              <>
                <Divider />
                <Typography.Title level={5}>执行记录</Typography.Title>
                <List
                  className="delivery-flight-list"
                  dataSource={flightsFor(deliveryTask.id)}
                  renderItem={(delivery) => {
                    const meta = FLIGHT_STATUS[delivery.lease.status] || {
                      text: delivery.lease.status,
                      color: "default",
                    };
                    return (
                      <List.Item>
                        <Space direction="vertical" size={8} style={{ width: "100%" }}>
                          <Space wrap>
                            <Typography.Text strong>{delivery.lease.principal_name}</Typography.Text>
                            <Tag>{delivery.lease.executor}</Tag>
                            <Tag color={meta.color}>{meta.text}</Tag>
                            <Typography.Text type="secondary">
                              第 {delivery.lease.attempt} 次
                            </Typography.Text>
                          </Space>
                          {delivery.lease.report?.summary && (
                            <Typography.Text>{delivery.lease.report.summary}</Typography.Text>
                          )}
                          {(delivery.lease.report?.changed_files || []).length > 0 && (
                            <Typography.Text type="secondary">
                              变更文件：{delivery.lease.report.changed_files.join("、")}
                            </Typography.Text>
                          )}
                          {(delivery.artifacts || []).map((artifact) => (
                            <Button
                              key={artifact.id}
                              type="link"
                              size="small"
                              icon={<DownloadOutlined />}
                              onClick={() => downloadArtifact(artifact)}
                              style={{ width: "fit-content", paddingInline: 0 }}
                            >
                              {artifact.path}
                            </Button>
                          ))}
                        </Space>
                      </List.Item>
                    );
                  }}
                />
              </>
            )}
          </>
        )}
      </Drawer>

      <Modal
        open={editingPlan}
        title="编辑方案"
        width="min(920px, calc(100vw - 32px))"
        okText="保存并重新排期"
        confirmLoading={busy}
        onCancel={() => setEditingPlan(false)}
        onOk={() => editForm.submit()}
      >
        <Form form={editForm} layout="vertical" onFinish={savePlan} requiredMark={false}>
          <Row gutter={16}>
            <Col xs={24} md={10}>
              <Form.Item
                name="title"
                label="方案名称"
                rules={[{ required: true, message: "请填写方案名称" }]}
              >
                <Input maxLength={160} />
              </Form.Item>
            </Col>
            <Col xs={24} md={14}>
              <Form.Item
                name="summary"
                label="方案摘要"
                rules={[{ required: true, message: "请填写方案摘要" }]}
              >
                <Input maxLength={500} />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col xs={24} md={8}>
              <Form.Item name="goals" label="目标（每行一项）">
                <Input.TextArea rows={4} />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item name="non_goals" label="不包含（每行一项）">
                <Input.TextArea rows={4} />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item
                name="acceptance_criteria"
                label="整体验收标准（每行一项）"
                rules={[{ required: true, message: "请填写整体验收标准" }]}
              >
                <Input.TextArea rows={4} />
              </Form.Item>
            </Col>
          </Row>

          <Divider orientation="left">任务</Divider>
          <Form.List name="tasks">
            {(fields, { add, remove }) => (
              <Space direction="vertical" size={12} style={{ width: "100%" }}>
                {fields.map((field, index) => (
                  <div className="task-editor-item" key={field.key}>
                    <div className="task-editor-heading">
                      <Typography.Text strong>任务 {index + 1}</Typography.Text>
                      <Button
                        type="text"
                        danger
                        aria-label={`删除任务 ${index + 1}`}
                        icon={<DeleteOutlined />}
                        disabled={fields.length === 1}
                        onClick={() => remove(field.name)}
                      />
                    </div>
                    <Row gutter={12}>
                      <Col xs={24} md={8}>
                        <Form.Item
                          {...field}
                          name={[field.name, "key"]}
                          label="任务 key"
                          rules={[
                            { required: true, message: "请填写任务 key" },
                            {
                              pattern: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
                              message: "使用小写字母、数字和连字符",
                            },
                          ]}
                        >
                          <Input placeholder="export-schedule" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item
                          {...field}
                          name={[field.name, "title"]}
                          label="任务名称"
                          rules={[{ required: true, message: "请填写任务名称" }]}
                        >
                          <Input />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={4}>
                        <Form.Item
                          {...field}
                          name={[field.name, "effort_hours"]}
                          label="工时"
                          rules={[{ required: true, message: "请填写工时" }]}
                        >
                          <InputNumber min={0.25} max={100000} step={0.5} style={{ width: "100%" }} />
                        </Form.Item>
                      </Col>
                    </Row>
                    <Form.Item
                      {...field}
                      name={[field.name, "description"]}
                      label="任务说明"
                      rules={[{ required: true, message: "请填写任务说明" }]}
                    >
                      <Input.TextArea rows={2} />
                    </Form.Item>
                    <Row gutter={12}>
                      <Col xs={24} md={8}>
                        <Form.Item
                          {...field}
                          name={[field.name, "required_capabilities"]}
                          label="能力（逗号分隔）"
                        >
                          <Input placeholder="backend, testing" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={8}>
                        <Form.Item
                          {...field}
                          name={[field.name, "depends_on"]}
                          label="依赖 task key（逗号分隔）"
                        >
                          <Input placeholder="design-api, prepare-data" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={8}>
                        <Form.Item
                          {...field}
                          name={[field.name, "requires_human"]}
                          label="执行约束"
                          valuePropName="checked"
                        >
                          <Checkbox>必须由 Human 负责</Checkbox>
                        </Form.Item>
                      </Col>
                    </Row>
                    <Form.Item
                      {...field}
                      name={[field.name, "acceptance_criteria"]}
                      label="任务验收标准（每行一项）"
                      rules={[{ required: true, message: "请填写任务验收标准" }]}
                    >
                      <Input.TextArea rows={3} />
                    </Form.Item>
                  </div>
                ))}
                <Button
                  block
                  type="dashed"
                  icon={<PlusOutlined />}
                  onClick={() =>
                    add({
                      key: `task-${fields.length + 1}`,
                      effort_hours: 1,
                      requires_human: false,
                    })
                  }
                >
                  添加任务
                </Button>
              </Space>
            )}
          </Form.List>
        </Form>
      </Modal>

      <Modal
        open={replanning}
        title="重新生成方案"
        okText="重新生成"
        confirmLoading={busy}
        onCancel={() => setReplanning(false)}
        onOk={() => replanForm.submit()}
      >
        <Form form={replanForm} layout="vertical" onFinish={requestReplan}>
          <Form.Item
            name="guidance"
            label="调整意见"
            rules={[{ required: true, message: "请填写调整意见" }]}
          >
            <Input.TextArea
              rows={5}
              maxLength={4000}
              showCount
              placeholder="例如：缩小首版范围，将导出格式限定为 Excel，并补充权限验收标准。"
            />
          </Form.Item>
          <Form.Item label="生成方式">
            <Select
              value={planner}
              onChange={setPlanner}
              options={[
                { value: "claude_code", label: "Claude Code" },
                { value: "codex", label: "Codex" },
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={Boolean(revisionTask)}
        title="退回修改"
        okText="确认退回"
        okButtonProps={{ danger: true }}
        confirmLoading={busy}
        onCancel={() => setRevisionTask(null)}
        onOk={() => revisionForm.submit()}
      >
        <Typography.Paragraph type="secondary">{revisionTask?.title}</Typography.Paragraph>
        <Form form={revisionForm} layout="vertical" onFinish={requestDeliveryRevision}>
          <Form.Item
            name="feedback"
            label="修改意见"
            rules={[{ required: true, message: "请填写具体修改意见" }]}
          >
            <Input.TextArea rows={5} maxLength={2000} showCount />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={Boolean(action)}
        title={
          action?.kind === "start"
            ? "授权开工"
            : action?.kind === "reassign"
              ? "转派任务"
              : "上报阻塞"
        }
        onCancel={() => setAction(null)}
        onOk={() => actionForm.submit()}
        okText="提交"
      >
        <Typography.Paragraph type="secondary">{action?.task?.title}</Typography.Paragraph>
        <Form form={actionForm} layout="vertical" onFinish={runAction}>
          {action?.kind === "start" && (
            <>
              <Form.Item name="agent" label="交给哪个执行器" rules={[{ required: true }]}>
                <Select
                  options={candidates.map((candidate) => ({
                    value: candidate.id,
                    label: candidate.name,
                  }))}
                  placeholder={candidates.length ? "选择一个 Agent" : "你还没有可用的个人 Agent"}
                />
              </Form.Item>
              <Form.Item name="executor" label="用什么执行" initialValue="claude_code">
                <Select
                  options={[
                    { value: "claude_code", label: "Claude Code" },
                    { value: "codex", label: "Codex" },
                  ]}
                />
              </Form.Item>
              <Typography.Text type="secondary">
                执行器会在隔离副本里改代码，完成后推分支并开草稿 MR。
              </Typography.Text>
            </>
          )}
          {action?.kind === "reassign" && (
            <Form.Item name="owner" label="转派给" rules={[{ required: true }]}>
              <Select
                options={(candidates || []).map((c) => ({
                  value: c.id || c.name,
                  label: c.name || c.id,
                }))}
                placeholder="选择接手的人或 Agent"
              />
            </Form.Item>
          )}
          {action?.kind !== "start" && (
            <Form.Item
              name="reason"
              label="原因"
              rules={[{ required: true, message: "写清楚原因" }]}
            >
              <Input.TextArea rows={3} placeholder="转派或阻塞的理由会保留在任务记录中" />
            </Form.Item>
          )}
        </Form>
      </Modal>

      <Button style={{ marginTop: 16 }} onClick={() => navigate(-1)}>
        返回
      </Button>
    </div>
  );
}
