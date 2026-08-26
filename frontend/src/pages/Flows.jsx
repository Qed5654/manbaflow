import { useEffect, useMemo, useState } from "react";
import { Alert, Progress, Segmented, Table, Tag, Typography } from "antd";
import { Link } from "react-router-dom";
import dayjs from "dayjs";

import { api } from "../api.js";
import { flowProgress, flowStatus, planningStatus } from "../presentation.js";

function rowBucket(row) {
  if (row.kind === "planning") return "planning";
  if (row.status === "draft") return "approval";
  if (row.status === "completed") return "completed";
  if ((row.tasks || []).some((task) => task.status === "submitted")) return "acceptance";
  return "active";
}

export default function Flows() {
  const [rows, setRows] = useState(null);
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");

  async function load() {
    try {
      const [flows, planning] = await Promise.all([api.flows(), api.planningRequests()]);
      const flowIds = new Set(flows.map((flow) => flow.id));
      const pending = planning
        .filter((request) => request.status !== "planned" && !flowIds.has(request.flow_id))
        .map((request) => ({
          ...request,
          kind: "planning",
          title: request.demand?.summary,
        }));
      setRows([...pending, ...flows.map((flow) => ({ ...flow, kind: "flow" }))]);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
    const timer = setInterval(load, 20_000);
    return () => clearInterval(timer);
  }, []);

  const visible = useMemo(
    () => (rows || []).filter((row) => filter === "all" || rowBucket(row) === filter),
    [rows, filter],
  );

  if (error && !rows) return <Alert type="error" message="需求列表加载失败" description={error} showIcon />;

  return (
    <div className="page-shell">
      <div className="page-heading">
        <div>
          <Typography.Title level={3}>需求</Typography.Title>
          <Typography.Paragraph type="secondary">你发起或参与的需求及交付进度。</Typography.Paragraph>
        </div>
      </div>

      {error && <Alert type="warning" message={error} showIcon style={{ marginBottom: 16 }} />}
      <Segmented
        className="flow-filter"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: "全部" },
          { value: "planning", label: "生成中" },
          { value: "approval", label: "待确认" },
          { value: "active", label: "进行中" },
          { value: "acceptance", label: "待验收" },
          { value: "completed", label: "已完成" },
        ]}
      />
      <Table
        className="flows-table"
        size="middle"
        rowKey={(row) => `${row.kind}:${row.id}`}
        loading={!rows}
        dataSource={visible}
        pagination={{ pageSize: 20, hideOnSinglePage: true }}
        scroll={{ x: 760 }}
        locale={{ emptyText: "这个分类暂时没有需求" }}
        columns={[
          {
            title: "状态",
            width: 110,
            render: (_, row) => {
              const meta = row.kind === "planning" ? planningStatus(row.status) : flowStatus(row.status);
              return <Tag color={meta.color}>{meta.text}</Tag>;
            },
          },
          {
            title: "需求",
            render: (_, row) => (
              <Link to={row.kind === "planning" ? `/planning/${row.id}` : `/flows/${row.id}`}>
                {row.title || row.prd?.title || row.demand?.summary}
              </Link>
            ),
          },
          {
            title: "提出人",
            width: 130,
            render: (_, row) => row.requester || row.demand?.requester || "—",
          },
          {
            title: "进度",
            width: 210,
            render: (_, row) => {
              if (row.kind === "planning") return <Typography.Text type="secondary">正在生成方案</Typography.Text>;
              const progress = flowProgress(row);
              return (
                <Progress
                  percent={progress.percent}
                  size="small"
                  format={() => `${progress.completed}/${progress.total}`}
                />
              );
            },
          },
          {
            title: "创建时间",
            width: 150,
            render: (_, row) => dayjs(row.created_at).format("MM月DD日 HH:mm"),
          },
        ]}
      />
    </div>
  );
}
