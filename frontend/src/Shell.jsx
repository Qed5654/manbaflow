import { useEffect, useMemo, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Avatar,
  Button,
  Drawer,
  Dropdown,
  Grid,
  Layout,
  Menu,
  Space,
  Spin,
  Tooltip,
  Typography,
} from "antd";
import {
  AppstoreOutlined,
  LogoutOutlined,
  MenuOutlined,
  NodeIndexOutlined,
  PlusOutlined,
  SettingOutlined,
  UserOutlined,
} from "@ant-design/icons";

import { api, auth } from "./api.js";
import LoginDialog from "./LoginDialog.jsx";

const { Sider, Header, Content } = Layout;

export default function Shell() {
  const location = useLocation();
  const navigate = useNavigate();
  const screens = Grid.useBreakpoint();
  const desktop = screens.lg !== false;
  const [context, setContext] = useState(null);
  const [checking, setChecking] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);

  async function probe() {
    try {
      setContext(await api.meContext());
    } catch {
      setContext(null);
    } finally {
      setChecking(false);
    }
  }

  useEffect(() => {
    probe();
  }, []);

  const nav = useMemo(() => {
    if (!context) return [];
    const items = [
      { key: "workbench", icon: <AppstoreOutlined />, label: "工作台" },
      { key: "flows", icon: <NodeIndexOutlined />, label: "需求" },
    ];
    if (context.capabilities.can_manage_system) {
      items.push({ key: "admin", icon: <SettingOutlined />, label: "管理" });
    }
    return items;
  }, [context]);

  const selected = location.pathname.startsWith("/admin")
    ? "admin"
    : location.pathname.startsWith("/flows") || location.pathname.startsWith("/planning")
      ? "flows"
      : location.pathname.startsWith("/workbench")
        ? "workbench"
        : "";

  if (checking) {
    return <div className="app-loading"><Spin size="large" /></div>;
  }
  if (!context) return <LoginDialog onSignedIn={probe} />;

  async function signOut() {
    await api.logout();
    auth.token = "";
    setContext(null);
    navigate("/workbench");
  }

  const navigation = (
    <div className="app-navigation">
      <Link className="app-brand" to="/workbench" onClick={() => setMenuOpen(false)}>
        <span className="app-mark">R</span>
        <Typography.Text strong>Relay</Typography.Text>
      </Link>
      <Menu
        mode="inline"
        selectedKeys={[selected]}
        items={nav.map((item) => ({
          ...item,
          label: <Link to={`/${item.key}`} onClick={() => setMenuOpen(false)}>{item.label}</Link>,
        }))}
      />
    </div>
  );

  return (
    <Layout className="app-layout">
      {desktop ? (
        <Sider theme="light" width={216} className="app-sider">{navigation}</Sider>
      ) : (
        <Drawer
          placement="left"
          width={216}
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          closable={false}
          styles={{ body: { padding: 0 } }}
        >
          {navigation}
        </Drawer>
      )}
      <Layout>
        <Header className="app-header">
          <div>
            {!desktop && (
              <Tooltip title="打开导航">
                <Button
                  type="text"
                  aria-label="打开导航"
                  icon={<MenuOutlined />}
                  onClick={() => setMenuOpen(true)}
                />
              </Tooltip>
            )}
          </div>
          <Space size={12}>
            {context.capabilities.can_create_demand && (
              <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate("/demands/new")}>
                新建需求
              </Button>
            )}
            <Dropdown
              trigger={["click"]}
              menu={{
                items: [
                  { key: "model", icon: <SettingOutlined />, label: "模型配置" },
                  { type: "divider" },
                  { key: "logout", icon: <LogoutOutlined />, label: "退出" },
                ],
                onClick: ({ key }) => (key === "logout" ? signOut() : navigate("/settings/model")),
              }}
            >
              <Button type="text" className="account-button">
                <Avatar size={26} icon={<UserOutlined />} />
                <span>{context.principal.name}</span>
              </Button>
            </Dropdown>
          </Space>
        </Header>
        <Content className="app-content">
          <Outlet context={{ identity: context.principal, context, refreshContext: probe }} />
        </Content>
      </Layout>
    </Layout>
  );
}
