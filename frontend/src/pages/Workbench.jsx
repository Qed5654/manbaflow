import { useEffect, useMemo, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import {
  Alert,
  App,
  Button,
  Empty,
  Form,
  Input,
  List,
  Modal,
  Segmented,
  Select,
  Space,
  Spin,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  FileDoneOutlined,
  MessageOutlined,
  ReloadOutlined,
  ToolOutlined,
} from "@ant-design/icons";

import { api } from "../api.js";
import { taskStatus } from "../presentation.js";

const ITEM_META = {
  planning: { label: "方案生成", icon: <ClockCircleOutlined />, color: "default" },
  plan_approval: { label: "方案确认", icon: <FileDoneOutlined />, color: "gold" },
  task: { label: "我的任务", icon: <ToolOutlined />, color: "blue" },
  acceptance: { label: "交付验收", icon: <CheckCircleOutlined />, color: "green" },
  attention: { label: "需要关注", icon: <ExclamationCircleOutlined />, color: "red" },
  message: { label: "待回执", icon: <MessageOutlined />, color: "purple" },
};

export default function Workbench() {
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const { context } = useOutletContext();
  const [data, setData] = useState(null);
  const [readiness, setReadiness] = useState(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [acting, setActing] = useState("");
  const [delivery, setDelivery] = useState(null);
  const [revision, setRevision] = useState(null);
  const [deliveryForm] = Form.useForm();
  const [revisionForm] = Form.useForm();

  async function load({ quiet = false } = {}) {
    if (!quiet) setError("");
    try {
      const [snapshot, setup] = await Promise.all([
        api.workbench(),
        api.readiness().catch(() => null),
      ]);
      setData(snapshot);
      setReadiness(setup);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
    const timer = setInterval(() => load({ quiet: true }), 20_000);
    return () => clearInterval(timer);
  }, []);

  const items = useMemo(() => {
    const source = data?.items || [];
    if (filter === "approvals") {
      return source.filter((item) => ["plan_approval", "acceptance"].includes(item.kind));
    }
    if (filter === "tasks") return source.filter((item) => item.kind === "task");
    if (filter === "urgent") return source.filter((item) => item.priority === "critical");
    return source;
  }, [data, filter]);

  async function mutate(item, operation) {
    setActing(item.id);
    try {
      if (operation === "approve_flow") await api.approveFlow(item.flow_id);
      if (operation === "accept_task") await api.taskAction(item.task.id, "accept");
      if (operation === "start_task") await api.taskAction(item.task.id, "start");
      if (operation === "submit_task") await api.submitTask(item.task.id);
      if (operation === "complete_task") await api.completeTask(item.task.id);
      if (operation === "acknowledge_message") await api.ackMessage(item.message.id);
      message.success("已处理");
      await load({ quiet: true });
    } catch (err) {
      message.error(err.message);
    } finally {
      setActing("");
    }
  }

  function run(item, operation) {
    if (operation === "view_flow") {
      navigate(`/flows/${item.flow_id}`);
      return;
    }
    if (operation === "view_planning") {
      navigate(`/planning/${item.id.replace("planning:", "")}`);
      return;
    }
    if (operation === "submit_task") {
      const hasEvidence =
        (item.task?.evidence || []).length > 0 ||
        (item.task?.external_artifacts || []).some((artifact) => artifact.verified);
      if (!hasEvidence) {
        setDelivery(item);
        deliveryForm.resetFields();
        return;
      }
    }
    if (operation === "request_task_revision") {
      setRevision(item);
      revisionForm.resetFields();
      return;
    }
    if (["approve_flow", "complete_task", "submit_task"].includes(operation)) {
      const acceptance = operation === "complete_task";
      modal.confirm({
        title: acceptance ? "确认交付符合验收标准？" : "确认执行这个操作？",
        content: acceptance
          ? "确认后该任务将完成；最后一个任务验收后，整个需求也会关闭。"
          : item.title,
        okText: acceptance ? "验收通过" : "确认",
        onOk: () => mutate(item, operation),
      });
      return;
    }
    mutate(item, operation);
  }

  async function submitDelivery(values) {
    const item = delivery;
    setActing(item.id);
    try {
      await api.addEvidence(item.task.id, {
        kind: values.kind,
        uri: values.uri.trim(),
        summary: values.summary.trim(),
      });
      await api.submitTask(item.task.id);
      message.success("已提交验收");
      setDelivery(null);
      deliveryForm.resetFields();
      await load({ quiet: true });
    } catch (err) {
      // Evidence 可能已经成功写入，重新加载后用户可以直接重试提交。
      setDelivery(null);
      message.error(err.message);
      await load({ quiet: true });
    } finally {
      setActing("");
    }
  }

  async function requestRevision(values) {
    const item = revision;
    setActing(item.id);
    try {
      await api.requestTaskRevision(item.task.id, { feedback: values.feedback.trim() });
      message.success("已退回负责人修改");
      setRevision(null);
      revisionForm.resetFields();
      await load({ quiet: true });
    } catch (err) {
      message.error(err.message);
    } finally {
      setActing("");
    }
  }

  const counts = data?.counts || {};
  return (
    <div className="page-shell">
      <div className="page-heading">
        <div>
          <Typography.Title level={3}>工作台</Typography.Title>
          <Typography.Paragraph type="secondary">
            {context.principal.name}，这里是当前需要你处理的事项。
          </Typography.Paragraph>
        </div>
        <Tooltip title="刷新">
          <Button
            aria-label="刷新工作台"
            icon={<ReloadOutlined />}
            onClick={() => load()}
          />
        </Tooltip>
      </div>

      <Segmented
        block
        className="workbench-filter"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: `全部 ${counts.total || 0}` },
          { value: "approvals", label: `待确认 ${counts.approvals || 0}` },
          { value: "tasks", label: `我的任务 ${counts.tasks || 0}` },
          { value: "urgent", label: `需关注 ${counts.urgent || 0}` },
        ]}
      />

      {context.capabilities.can_create_demand && readiness?.credentialed_agent_count === 0 && (
        <Alert
          className="readiness-alert"
          type="warning"
          showIcon
          message="规划队列还没有可认证的 Agent"
          description="新需求会保留在队列中，直到为 Agent 签发令牌并启动 Worker。"
          action={
            context.capabilities.can_manage_system ? (
              <Button size="small" onClick={() => navigate("/admin/agents")}>检查 Agent</Button>
            ) : null
          }
        />
      )}
      {context.capabilities.can_create_demand &&
        readiness?.credentialed_agent_count > 0 &&
        !readiness.model_provider_configured && (
          <Alert
            className="readiness-alert"
            type="info"
            showIcon
            message="当前账号未配置模型服务"
            description="生成方案时会使用 Worker 自身环境中的模型凭据。"
            action={<Button size="small" onClick={() => navigate("/settings/model")}>配置模型</Button>}
          />
        )}

      {error && (
        <Alert
          type="error"
          showIcon
          message="工作台加载失败"
          description={error}
          action={<Button onClick={() => load()}>重试</Button>}
        />
      )}

      {!data && !error ? (
        <div className="page-loading"><Spin /></div>
      ) : (
        <List
          className="action-list"
          dataSource={items}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={filter === "all" ? "当前没有需要你处理的事项" : "这个分类暂时为空"}
              />
            ),
          }}
          renderItem={(item) => {
            const meta = ITEM_META[item.kind] || ITEM_META.task;
            const status = item.task ? taskStatus(item.task.status) : null;
            return (
              <List.Item
                className={`action-item priority-${item.priority}`}
                actions={item.actions.map((operation) => (
                  <Button
                    key={operation.kind}
                    type={operation.primary ? "primary" : "text"}
                    loading={acting === item.id && operation.kind !== "view_flow"}
                    onClick={() => run(item, operation.kind)}
                  >
                    {operation.label}
                  </Button>
                ))}
              >
                <List.Item.Meta
                  avatar={<div className={`action-icon action-icon-${meta.color}`}>{meta.icon}</div>}
                  title={
                    <Space size={8} wrap>
                      <Typography.Text strong>{item.title}</Typography.Text>
                      <Tag color={meta.color}>{meta.label}</Tag>
                      {item.priority === "critical" && <Tag color="red">优先处理</Tag>}
                      {status && <Tag color={status.color}>{status.text}</Tag>}
                    </Space>
                  }
                  description={
                    <Space direction="vertical" size={2}>
                      <Typography.Text type="secondary">{item.flow_title}</Typography.Text>
                      <Typography.Text>{item.description}</Typography.Text>
                    </Space>
                  }
                />
              </List.Item>
            );
          }}
        />
      )}

      <Modal
        open={Boolean(delivery)}
        title="提交交付证据"
        okText="提交验收"
        confirmLoading={acting === delivery?.id}
        onCancel={() => setDelivery(null)}
        onOk={() => deliveryForm.submit()}
      >
        <Typography.Paragraph type="secondary">{delivery?.title}</Typography.Paragraph>
        <Form form={deliveryForm} layout="vertical" onFinish={submitDelivery}>
          <Form.Item name="kind" label="证据类型" initialValue="pull_request">
            <Select
              options={[
                { value: "pull_request", label: "合并请求" },
                { value: "document", label: "文档" },
                { value: "test_report", label: "测试报告" },
                { value: "other", label: "其他" },
              ]}
            />
          </Form.Item>
          <Form.Item
            name="uri"
            label="证据链接"
            rules={[{ required: true, message: "请填写可供验收的链接或文件路径" }]}
          >
            <Input placeholder="https://gitlab.example.com/group/project/-/merge_requests/42" />
          </Form.Item>
          <Form.Item
            name="summary"
            label="交付说明"
            rules={[{ required: true, message: "请简要说明完成内容和验证结果" }]}
          >
            <Input.TextArea rows={3} maxLength={1000} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={Boolean(revision)}
        title="退回修改"
        okText="确认退回"
        okButtonProps={{ danger: true }}
        confirmLoading={acting === revision?.id}
        onCancel={() => setRevision(null)}
        onOk={() => revisionForm.submit()}
      >
        <Typography.Paragraph type="secondary">{revision?.title}</Typography.Paragraph>
        <Form form={revisionForm} layout="vertical" onFinish={requestRevision}>
          <Form.Item
            name="feedback"
            label="修改意见"
            rules={[{ required: true, message: "请填写具体修改意见" }]}
          >
            <Input.TextArea rows={5} maxLength={2000} showCount />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
