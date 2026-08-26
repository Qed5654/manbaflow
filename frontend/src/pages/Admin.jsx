import { useEffect, useState } from "react";
import { Navigate, useNavigate, useOutletContext } from "react-router-dom";
import {
  CheckCircleOutlined,
  DatabaseOutlined,
  RobotOutlined,
} from "@ant-design/icons";
import { Alert, Button, List, Steps, Typography } from "antd";

import { api } from "../api.js";

const ITEMS = [
  {
    key: "repositories",
    icon: <DatabaseOutlined />,
    title: "代码仓库",
    description: "登记需求可以关联的 GitLab 项目，并检查默认分支与访问权限。",
  },
  {
    key: "agents",
    icon: <RobotOutlined />,
    title: "Agent 与执行器",
    description: "管理任务执行器、能力标签、接入令牌和方案生成队列。",
  },
];

export default function Admin() {
  const navigate = useNavigate();
  const { context } = useOutletContext();
  const [readiness, setReadiness] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.readiness().then(setReadiness).catch((err) => setError(err.message));
  }, []);

  if (!context.capabilities.can_manage_system) return <Navigate to="/workbench" replace />;

  const checks = readiness
    ? [
        {
          title: "登记代码仓库",
          ready: readiness.active_repository_count > 0,
          description: readiness.active_repository_count
            ? `已有 ${readiness.active_repository_count} 个可用仓库`
            : "代码类需求目前无法绑定目标项目",
          action: () => navigate("/admin/repositories"),
          actionLabel: "管理仓库",
        },
        {
          title: "注册执行器",
          ready: readiness.active_agent_count > 0,
          description: readiness.active_agent_count
            ? `已有 ${readiness.active_agent_count} 个启用的 Agent`
            : "还没有 Agent 可以领取规划或执行任务",
          action: () => navigate("/admin/agents"),
          actionLabel: "管理 Agent",
        },
        {
          title: "签发接入令牌",
          ready: readiness.credentialed_agent_count > 0,
          description: readiness.credentialed_agent_count
            ? `${readiness.credentialed_agent_count} 个 Agent 持有有效令牌`
            : "Agent 尚无有效令牌，无法向控制面认证",
          action: () => navigate("/admin/agents"),
          actionLabel: "签发令牌",
        },
        {
          title: "配置个人模型",
          ready: readiness.model_provider_configured,
          description: readiness.model_provider_configured
            ? "当前账号已配置模型服务"
            : "未配置时将使用 Worker 自身环境中的模型凭据",
          action: () => navigate("/settings/model"),
          actionLabel: "模型配置",
        },
      ]
    : [];

  return (
    <div className="page-shell">
      <div className="page-heading">
        <div>
          <Typography.Title level={3}>管理</Typography.Title>
          <Typography.Paragraph type="secondary">组织接入与执行环境设置。</Typography.Paragraph>
        </div>
      </div>
      {error && <Alert type="error" showIcon message="无法读取环境状态" description={error} />}
      {checks.length > 0 && (
        <section className="readiness-panel">
          <Typography.Title level={5}>接入检查</Typography.Title>
          <Steps
            direction="vertical"
            size="small"
            items={checks.map((check) => ({
              status: check.ready ? "finish" : "wait",
              icon: check.ready ? <CheckCircleOutlined /> : undefined,
              title: check.title,
              description: (
                <div className="readiness-description">
                  <Typography.Text type="secondary">{check.description}</Typography.Text>
                  <Button size="small" type="link" onClick={check.action}>
                    {check.actionLabel}
                  </Button>
                </div>
              ),
            }))}
          />
        </section>
      )}
      <List
        className="settings-list"
        dataSource={ITEMS}
        renderItem={(item) => (
          <List.Item onClick={() => navigate(`/admin/${item.key}`)}>
            <List.Item.Meta
              avatar={<div className="settings-icon">{item.icon}</div>}
              title={item.title}
              description={item.description}
            />
          </List.Item>
        )}
      />
    </div>
  );
}
