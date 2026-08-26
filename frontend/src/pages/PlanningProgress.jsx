import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Alert, Button, Progress, Space, Spin, Steps, Tag, Typography } from "antd";

import { api } from "../api.js";
import { planningStatus } from "../presentation.js";

export default function PlanningProgress() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [request, setRequest] = useState(null);
  const [error, setError] = useState("");

  async function load() {
    try {
      const value = await api.planningRequest(id);
      setRequest(value);
      setError("");
      if (value.status === "planned") navigate(`/flows/${value.flow_id}`, { replace: true });
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
    const timer = setInterval(load, 3_000);
    return () => clearInterval(timer);
  }, [id]);

  if (error && !request) {
    return <Alert type="error" showIcon message="无法读取生成进度" description={error} />;
  }
  if (!request) return <div className="page-loading"><Spin /></div>;

  const meta = planningStatus(request.status);
  const failed = request.status === "failed";
  return (
    <div className="page-shell page-narrow">
      <div className="page-heading">
        <div>
          <Typography.Title level={3}>正在生成方案</Typography.Title>
          <Typography.Paragraph type="secondary">{request.demand?.summary}</Typography.Paragraph>
        </div>
        <Tag color={meta.color}>{meta.text}</Tag>
      </div>

      <section className="process-panel">
        <Steps
          current={meta.step}
          status={failed ? "error" : "process"}
          items={[{ title: "等待执行器" }, { title: "分析与拆解" }, { title: "确认方案" }]}
        />
        {!failed && <Progress percent={meta.step === 0 ? 15 : 65} showInfo={false} status="active" />}
        <Typography.Paragraph type="secondary">
          {request.status === "queued" && "需求已保存。执行器领取后会开始分析，不需要停留在此页面。"}
          {request.status === "claimed" && "执行器正在生成 PRD、任务拆解和工期估算。完成后会自动打开方案。"}
          {failed && (request.error || "执行器未能生成方案。")}
        </Typography.Paragraph>
        <Space>
          <Button onClick={() => navigate("/workbench")}>返回工作台</Button>
          {failed && (
            <Button
              type="primary"
              onClick={() => navigate("/demands/new", { state: { summary: request.demand?.summary } })}
            >
              重新提交
            </Button>
          )}
        </Space>
      </section>
    </div>
  );
}
