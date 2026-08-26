import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate, useOutletContext } from "react-router-dom";
import { Alert, App, Button, Form, Input, Select, Typography } from "antd";

import { api } from "../api.js";

export default function NewDemand() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const { context } = useOutletContext();
  const [repositories, setRepositories] = useState([]);
  const [planner, setPlanner] = useState("claude_code");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api.repositories(), api.myProvider().catch(() => null)])
      .then(([rows, provider]) => {
        setRepositories(rows.filter((repository) => repository.active));
        if (provider?.provider === "openai") setPlanner("codex");
      })
      .catch((err) => setError(err.message));
  }, []);

  if (!context.capabilities.can_create_demand) return <Navigate to="/workbench" replace />;

  async function submit(values) {
    setBusy(true);
    setError("");
    try {
      const result = await api.createDemand({
        summary: values.summary.trim(),
        planner,
        timeout_seconds: 300,
        ...(values.repository ? { repository: values.repository } : {}),
      });
      message.success("需求已保存，开始生成方案");
      navigate(`/planning/${result.planning_request.id}`, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-shell page-narrow">
      <div className="page-heading">
        <div>
          <Typography.Title level={3}>新建需求</Typography.Title>
          <Typography.Paragraph type="secondary">
            说明要交付的结果和验收要求，系统会自动生成方案并匹配负责人。
          </Typography.Paragraph>
        </div>
      </div>

      <section className="process-panel demand-form-panel">
        {error && <Alert type="error" message="无法提交需求" description={error} showIcon />}
        <Form
          layout="vertical"
          onFinish={submit}
          initialValues={{ summary: location.state?.summary || "" }}
          requiredMark={false}
        >
          <Form.Item
            name="summary"
            label="需要交付什么"
            extra="建议写清目标、范围、期限和验收方式。"
            rules={[{ required: true, message: "请填写需求" }]}
          >
            <Input.TextArea
              rows={7}
              maxLength={4000}
              showCount
              autoFocus
              placeholder="例如：教师端支持导出当日课表。导出为 Excel，字段与现有课表一致，本周五前交付并补充自动化测试。"
            />
          </Form.Item>
          <Form.Item name="repository" label="目标项目（可选）">
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="选择代码仓库"
              options={repositories.map((repository) => ({
                value: repository.id,
                label: `${repository.name}（${repository.gitlab_project_path}）`,
              }))}
            />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={busy}>
            生成方案
          </Button>
        </Form>
      </section>
    </div>
  );
}
