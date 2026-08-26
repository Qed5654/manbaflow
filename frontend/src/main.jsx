import React from "react";
import ReactDOM from "react-dom/client";
import { ConfigProvider, App as AntApp } from "antd";
import zhCN from "antd/locale/zh_CN";
import { RouterProvider, createBrowserRouter, Navigate } from "react-router-dom";
import dayjs from "dayjs";
import "dayjs/locale/zh-cn";
import "./app.css";

import Shell from "./Shell.jsx";
import Repositories from "./pages/Repositories.jsx";
import NewDemand from "./pages/NewDemand.jsx";
import Flows from "./pages/Flows.jsx";
import Agents from "./pages/Agents.jsx";
import ModelProvider from "./pages/ModelProvider.jsx";
import FlowDetail from "./pages/FlowDetail.jsx";
import Workbench from "./pages/Workbench.jsx";
import PlanningProgress from "./pages/PlanningProgress.jsx";
import Admin from "./pages/Admin.jsx";
import RequireSystemAdmin from "./components/RequireSystemAdmin.jsx";

dayjs.locale("zh-cn");

// 路由挂在 /console 下：nginx 把整个前缀转给控制面，控制面对未知子路径
// 也返回同一个 index.html，刷新任意页面都不会 404。
const router = createBrowserRouter(
  [
    {
      path: "/",
      element: <Shell />,
      children: [
        { index: true, element: <Navigate to="workbench" replace /> },
        { path: "workbench", element: <Workbench /> },
        { path: "demands/new", element: <NewDemand /> },
        { path: "planning/:id", element: <PlanningProgress /> },
        { path: "flows", element: <Flows /> },
        { path: "flows/:id", element: <FlowDetail /> },
        { path: "admin", element: <Admin /> },
        {
          path: "admin/repositories",
          element: <RequireSystemAdmin><Repositories /></RequireSystemAdmin>,
        },
        {
          path: "admin/agents",
          element: <RequireSystemAdmin><Agents /></RequireSystemAdmin>,
        },
        { path: "settings/model", element: <ModelProvider /> },
        { path: "overview", element: <Navigate to="/workbench" replace /> },
        { path: "inbox", element: <Navigate to="/workbench" replace /> },
        { path: "approvals", element: <Navigate to="/workbench" replace /> },
        { path: "flights", element: <Navigate to="/flows" replace /> },
        { path: "repositories", element: <Navigate to="/admin/repositories" replace /> },
        { path: "agents", element: <Navigate to="/admin/agents" replace /> },
      ],
    },
  ],
  { basename: "/console" },
);

const theme = {
  token: {
    colorPrimary: "#4f46e5",
    borderRadius: 8,
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif',
  },
};

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ConfigProvider locale={zhCN} theme={theme}>
      <AntApp>
        <RouterProvider router={router} />
      </AntApp>
    </ConfigProvider>
  </React.StrictMode>,
);
