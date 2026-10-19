import {
  AlertOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  DeleteOutlined,
  EyeOutlined,
  InfoCircleOutlined,
  LinkOutlined,
  NotificationOutlined,
  PlusOutlined,
  SendOutlined,
  StopOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Col,
  Empty,
  Form,
  Grid,
  Input,
  Modal,
  Popconfirm,
  Progress,
  Row,
  Segmented,
  Select,
  Space,
  Spin,
  Statistic,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import type { AuthContextResponse } from '@contracts/auth';
import type {
  BroadcastButtonDto,
  BroadcastPriority,
  CreateStaffBroadcastInput,
  DeliveryStatus,
  StaffBroadcastDetailDto,
  StaffBroadcastSummaryDto,
} from '@contracts/staff-broadcast';
import { apiRequest } from '@client/lib/api';

const { Title, Paragraph } = Typography;
const { useBreakpoint } = Grid;

interface StoreEmployeeOption {
  id: string;
  displayName: string;
  username: string;
  roleName: string;
}

const BUTTON_PRESETS: Array<{
  id: string;
  name: string;
  buttons: BroadcastButtonDto[];
}> = [
  {
    id: 'ack',
    name: '1 nút: "Đã hiểu"',
    buttons: [{ id: 'ack', label: 'Đã hiểu', style: 'primary', action: 'DISMISS' }],
  },
  {
    id: 'agree_decline',
    name: '2 nút: "Đồng ý" / "Từ chối"',
    buttons: [
      { id: 'agree', label: 'Đồng ý', style: 'success', action: 'DISMISS' },
      { id: 'decline', label: 'Từ chối', style: 'danger', action: 'DISMISS' },
    ],
  },
  {
    id: 'shift',
    name: '2 nút: "Nhận ca" / "Bận việc"',
    buttons: [
      { id: 'accept_shift', label: 'Nhận ca', style: 'success', action: 'DISMISS' },
      { id: 'busy', label: 'Bận việc riêng', style: 'default', action: 'DISMISS' },
    ],
  },
  {
    id: 'info',
    name: '3 nút: "Đồng ý" / "Xem link" / "Từ chối"',
    buttons: [
      { id: 'confirm', label: 'Đồng ý', style: 'success', action: 'DISMISS' },
      { id: 'info', label: 'Xem chi tiết', style: 'primary', action: 'LINK', url: 'https://propos.vn' },
      { id: 'cannot', label: 'Từ chối', style: 'danger', action: 'DISMISS' },
    ],
  },
];

function formatDateTime(timestamp: number | null | undefined): string {
  if (!timestamp) return '—';
  const date = new Date(timestamp);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${hours}:${minutes} ${day}/${month}/${year}`;
}

function renderPriorityTag(priority: BroadcastPriority) {
  switch (priority) {
    case 'URGENT':
      return (
        <Tag color="error" icon={<AlertOutlined />}>
          Khẩn cấp
        </Tag>
      );
    case 'IMPORTANT':
      return (
        <Tag color="warning" icon={<NotificationOutlined />}>
          Quan trọng
        </Tag>
      );
    case 'NORMAL':
    default:
      return (
        <Tag color="blue" icon={<InfoCircleOutlined />}>
          Bình thường
        </Tag>
      );
  }
}

export function OwnerBroadcastsPage() {
  const queryClient = useQueryClient();
  const screens = useBreakpoint();
  const isMobile = !screens.md;
  const isDesktop = screens.lg ?? true;

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [selectedBroadcastId, setSelectedBroadcastId] = useState<string | null>(null);

  // Form state
  const [form] = Form.useForm<CreateStaffBroadcastInput>();
  const [formPriority, setFormPriority] = useState<BroadcastPriority>('NORMAL');
  const [formTargetType, setFormTargetType] = useState<'ALL' | 'SPECIFIC'>('ALL');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('ack');
  const [isCustomizingButtons, setIsCustomizingButtons] = useState(false);
  const [buttonsList, setButtonsList] = useState<BroadcastButtonDto[]>([
    { id: 'ack', label: 'Đã hiểu', style: 'primary', action: 'DISMISS' },
  ]);
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewMessage, setPreviewMessage] = useState('');
  const [modalTab, setModalTab] = useState<'form' | 'preview'>('form');

  // Auth context for CSRF token
  const authContext = useQuery({
    queryKey: ['auth-context'],
    queryFn: () => apiRequest<AuthContextResponse>('/api/v1/auth/context'),
  });
  const csrfToken = authContext.data?.csrfToken ?? '';

  // Query broadcasts
  const broadcastsQuery = useQuery({
    queryKey: ['owner-broadcasts'],
    queryFn: () => apiRequest<StaffBroadcastSummaryDto[]>('/api/v1/owner/broadcasts'),
  });

  // Query store active employees
  const employeesQuery = useQuery({
    queryKey: ['owner-broadcast-recipients'],
    queryFn: () => apiRequest<StoreEmployeeOption[]>('/api/v1/owner/broadcasts/recipients'),
    enabled: createModalOpen,
  });

  // Query selected broadcast detail
  const detailQuery = useQuery({
    queryKey: ['owner-broadcast-detail', selectedBroadcastId],
    queryFn: () =>
      selectedBroadcastId
        ? apiRequest<StaffBroadcastDetailDto>(`/api/v1/owner/broadcasts/${selectedBroadcastId}`)
        : null,
    enabled: Boolean(selectedBroadcastId),
    refetchInterval: selectedBroadcastId ? 8000 : false,
  });

  // Mutations
  const createMutation = useMutation({
    mutationFn: (values: CreateStaffBroadcastInput) =>
      apiRequest<{ id: string; created: boolean }>('/api/v1/owner/broadcasts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify(values),
      }),
    onSuccess: () => {
      toast.success('Đã gửi thông báo thành công đến POS nhân viên');
      queryClient.invalidateQueries({ queryKey: ['owner-broadcasts'] });
      setCreateModalOpen(false);
      form.resetFields();
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Lỗi khi tạo thông báo');
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ cancelled: boolean }>(`/api/v1/owner/broadcasts/${id}/cancel`, {
        method: 'POST',
        headers: {
          'X-CSRF-Token': csrfToken,
        },
      }),
    onSuccess: () => {
      toast.success('Đã dừng phát thông báo thành công');
      queryClient.invalidateQueries({ queryKey: ['owner-broadcasts'] });
      if (selectedBroadcastId) {
        queryClient.invalidateQueries({ queryKey: ['owner-broadcast-detail', selectedBroadcastId] });
      }
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Lỗi khi dừng thông báo');
    },
  });

  const handleOpenCreateModal = () => {
    form.resetFields();
    setFormPriority('NORMAL');
    setFormTargetType('ALL');
    setSelectedPresetId('ack');
    setIsCustomizingButtons(false);
    setButtonsList([
      { id: 'ack', label: 'Đã hiểu', style: 'primary', action: 'DISMISS' },
    ]);
    setPreviewTitle('');
    setPreviewMessage('');
    setModalTab('form');
    setCreateModalOpen(true);
  };

  const applyPreset = (presetButtons: BroadcastButtonDto[]) => {
    const cloned = JSON.parse(JSON.stringify(presetButtons));
    setButtonsList(cloned);
  };

  const handleAddButton = () => {
    if (buttonsList.length >= 5) {
      toast.warning('Tối đa 5 nút phản hồi');
      return;
    }
    const newBtn: BroadcastButtonDto = {
      id: `btn_${Date.now()}`,
      label: `Nút ${buttonsList.length + 1}`,
      style: 'default',
      action: 'DISMISS',
    };
    const updated = [...buttonsList, newBtn];
    setButtonsList(updated);
  };

  const handleRemoveButton = (index: number) => {
    if (buttonsList.length <= 1) {
      toast.warning('Cần ít nhất 1 nút phản hồi');
      return;
    }
    const updated = buttonsList.filter((_, i) => i !== index);
    setButtonsList(updated);
  };

  const handleButtonChange = (
    index: number,
    field: keyof BroadcastButtonDto,
    val: string,
  ) => {
    const updated = [...buttonsList];
    const current = updated[index];
    if (current) {
      updated[index] = { ...current, [field]: val };
      setButtonsList(updated);
    }
  };

  const handleFinishCreate = async (values: CreateStaffBroadcastInput) => {
    const title = (values.title || '').trim();
    const message = (values.message || '').trim();

    if (!title) {
      toast.error('Vui lòng nhập tiêu đề thông báo');
      return;
    }
    if (!message) {
      toast.error('Vui lòng nhập nội dung thông báo');
      return;
    }

    if (buttonsList.length === 0) {
      toast.error('Cần ít nhất 1 nút phản hồi');
      return;
    }

    const cleanedButtons: BroadcastButtonDto[] = buttonsList.map((btn, index) => {
      const cleanBtn: BroadcastButtonDto = {
        id: (btn.id || `btn_${index + 1}`).trim(),
        label: (btn.label || 'Đã hiểu').trim(),
        style: btn.style || 'primary',
        action: btn.action || 'DISMISS',
      };
      if (btn.action === 'LINK' && btn.url && btn.url.trim().length > 0) {
        cleanBtn.url = btn.url.trim();
      }
      return cleanBtn;
    });

    const targetUserIds = formTargetType === 'SPECIFIC' ? (values.targetUserIds ?? []) : [];
    if (formTargetType === 'SPECIFIC' && targetUserIds.length === 0) {
      toast.error('Vui lòng chọn ít nhất một nhân viên nhận thông báo');
      return;
    }

    createMutation.mutate({
      title,
      message,
      priority: formPriority,
      targetType: formTargetType,
      targetUserIds,
      buttons: cleanedButtons,
    });
  };

  // Top level statistics
  const stats = useMemo(() => {
    const list = broadcastsQuery.data ?? [];
    const total = list.length;
    const active = list.filter((b) => b.status === 'ACTIVE').length;
    let sumTargets = 0;
    let sumResponded = 0;
    for (const b of list) {
      sumTargets += b.totalTargets;
      sumResponded += b.respondedCount;
    }
    const rate = sumTargets > 0 ? Math.round((sumResponded / sumTargets) * 100) : 0;
    return { total, active, rate };
  }, [broadcastsQuery.data]);

  const columns = [
    {
      title: 'Tiêu đề & Nội dung',
      dataIndex: 'title',
      key: 'title',
      width: 280,
      render: (text: string, record: StaffBroadcastSummaryDto) => (
        <div style={{ wordBreak: 'break-word', overflowWrap: 'break-word' }}>
          <div style={{ fontWeight: 600, fontSize: 14, color: '#0f172a', lineHeight: 1.4 }}>{text}</div>
          <div
            style={{
              fontSize: 12,
              color: '#64748b',
              marginTop: 3,
              lineHeight: 1.4,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {record.message}
          </div>
        </div>
      ),
    },
    {
      title: 'Mức độ',
      dataIndex: 'priority',
      key: 'priority',
      width: 120,
      render: (priority: BroadcastPriority) => renderPriorityTag(priority),
    },
    {
      title: 'Đối tượng',
      dataIndex: 'targetType',
      key: 'targetType',
      width: 140,
      render: (type: 'ALL' | 'SPECIFIC', record: StaffBroadcastSummaryDto) =>
        type === 'ALL' ? (
          <Tag color="cyan" icon={<TeamOutlined />}>
            Tất cả
          </Tag>
        ) : (
          <Tag color="purple" icon={<UserOutlined />}>
            {record.totalTargets} nhân viên
          </Tag>
        ),
    },
    {
      title: 'Tiến độ nhận & phản hồi',
      key: 'progress',
      width: 190,
      render: (_: unknown, record: StaffBroadcastSummaryDto) => {
        const deliveredPct =
          record.totalTargets > 0
            ? Math.round((record.deliveredCount / record.totalTargets) * 100)
            : 0;
        const respondedPct =
          record.totalTargets > 0
            ? Math.round((record.respondedCount / record.totalTargets) * 100)
            : 0;

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
              <span style={{ color: '#0284c7' }}>
                Đã xem: {record.deliveredCount}/{record.totalTargets}
              </span>
              <span style={{ fontWeight: 600 }}>{deliveredPct}%</span>
            </div>
            <Progress percent={deliveredPct} size="small" showInfo={false} strokeColor="#0284c7" />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginTop: 2 }}>
              <span style={{ color: '#10b981' }}>
                Phản hồi: {record.respondedCount}/{record.totalTargets}
              </span>
              <span style={{ fontWeight: 600 }}>{respondedPct}%</span>
            </div>
            <Progress percent={respondedPct} size="small" showInfo={false} strokeColor="#10b981" />
          </div>
        );
      },
    },
    {
      title: 'Thời gian',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 140,
      render: (time: number) => (
        <span style={{ fontSize: 12.5, color: '#475569' }}>{formatDateTime(time)}</span>
      ),
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      width: 110,
      render: (status: 'ACTIVE' | 'CANCELLED' | 'EXPIRED') => {
        if (status === 'ACTIVE') return <Badge status="processing" text="Đang phát" />;
        if (status === 'CANCELLED') return <Badge status="default" text="Đã hủy" />;
        return <Badge status="warning" text="Hết hạn" />;
      },
    },
    {
      title: 'Thao tác',
      key: 'action',
      fixed: 'right' as const,
      width: 130,
      render: (_: unknown, record: StaffBroadcastSummaryDto) => (
        <Space size="small">
          <Button
            type="primary"
            ghost
            size="small"
            icon={<EyeOutlined />}
            onClick={() => setSelectedBroadcastId(record.id)}
          >
            Chi tiết
          </Button>
          {record.status === 'ACTIVE' ? (
            <Popconfirm
              title="Dừng phát thông báo?"
              description="Thông báo này sẽ không hiển thị trên POS nữa."
              okText="Dừng ngay"
              cancelText="Quay lại"
              okButtonProps={{ danger: true }}
              onConfirm={() => cancelMutation.mutate(record.id)}
            >
              <Button danger size="small" icon={<StopOutlined />}>
                Dừng
              </Button>
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Page Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <Title level={4} style={{ margin: 0, fontWeight: 700, color: '#0f172a' }}>
            Thông báo POS nhân viên
          </Title>
          <Paragraph type="secondary" style={{ margin: 0, marginTop: 2, fontSize: 13 }}>
            Gửi thông báo tức thì lên màn hình POS nhân viên khi mở ca hoặc truy cập hệ thống.
          </Paragraph>
        </div>
        <Button
          type="primary"
          icon={<SendOutlined />}
          style={{
            background: 'linear-gradient(135deg, #0975f7 0%, #0052cc 100%)',
            boxShadow: '0 2px 8px rgba(9, 117, 247, 0.25)',
            borderRadius: 8,
            fontWeight: 600,
            height: 38,
          }}
          onClick={handleOpenCreateModal}
        >
          Tạo thông báo mới
        </Button>
      </div>

      {/* Top statistics summary cards */}
      <Row gutter={[12, 12]}>
        <Col xs={12} sm={8}>
          <Card
            bordered={false}
            style={{
              borderRadius: 12,
              background: '#ffffff',
              boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
              border: '1px solid #f1f5f9',
            }}
            bodyStyle={{ padding: '12px 16px' }}
          >
            <Statistic
              title={<span style={{ fontSize: 12.5, color: '#64748b' }}>Tổng đã gửi</span>}
              value={stats.total}
              prefix={<NotificationOutlined style={{ color: '#0975f7', fontSize: 15 }} />}
              valueStyle={{ fontSize: 19, fontWeight: 700 }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={8}>
          <Card
            bordered={false}
            style={{
              borderRadius: 12,
              background: '#ffffff',
              boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
              border: '1px solid #f1f5f9',
            }}
            bodyStyle={{ padding: '12px 16px' }}
          >
            <Statistic
              title={<span style={{ fontSize: 12.5, color: '#64748b' }}>Đang phát (Active)</span>}
              value={stats.active}
              valueStyle={{ color: '#10b981', fontSize: 19, fontWeight: 700 }}
              prefix={<SendOutlined style={{ color: '#10b981', fontSize: 15 }} />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card
            bordered={false}
            style={{
              borderRadius: 12,
              background: '#ffffff',
              boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
              border: '1px solid #f1f5f9',
            }}
            bodyStyle={{ padding: '12px 16px' }}
          >
            <Statistic
              title={<span style={{ fontSize: 12.5, color: '#64748b' }}>Tỷ lệ phản hồi</span>}
              value={stats.rate}
              suffix="%"
              valueStyle={{ color: '#0284c7', fontSize: 19, fontWeight: 700 }}
              prefix={<CheckCircleOutlined style={{ color: '#0284c7', fontSize: 15 }} />}
            />
          </Card>
        </Col>
      </Row>

      {/* Broadcasts container: Mobile Cards View on small screens, Ant Table on desktop */}
      <Card
        bordered={false}
        style={{
          borderRadius: 14,
          boxShadow: '0 1px 4px rgba(0,0,0,0.05)',
        }}
        bodyStyle={{ padding: isMobile ? 8 : 12 }}
      >
        {isMobile ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {(broadcastsQuery.data ?? []).length === 0 ? (
              <Empty description="Chưa có thông báo nào được tạo" />
            ) : (
              (broadcastsQuery.data ?? []).map((record) => {
                const deliveredPct =
                  record.totalTargets > 0
                    ? Math.round((record.deliveredCount / record.totalTargets) * 100)
                    : 0;
                const respondedPct =
                  record.totalTargets > 0
                    ? Math.round((record.respondedCount / record.totalTargets) * 100)
                    : 0;

                return (
                  <Card
                    key={record.id}
                    bordered={false}
                    style={{
                      borderRadius: 12,
                      background: '#ffffff',
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                    }}
                    bodyStyle={{ padding: 12 }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 6,
                        gap: 6,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        {renderPriorityTag(record.priority)}
                        {record.status === 'ACTIVE' ? (
                          <Badge status="processing" text={<span style={{ fontSize: 12 }}>Đang phát</span>} />
                        ) : record.status === 'CANCELLED' ? (
                          <Badge status="default" text={<span style={{ fontSize: 12 }}>Đã dừng</span>} />
                        ) : (
                          <Badge status="warning" text={<span style={{ fontSize: 12 }}>Hết hạn</span>} />
                        )}
                      </div>
                      <span style={{ fontSize: 11.5, color: '#94a3b8', flexShrink: 0 }}>
                        {formatDateTime(record.createdAt)}
                      </span>
                    </div>

                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 14.5,
                        color: '#0f172a',
                        marginBottom: 4,
                        wordBreak: 'break-word',
                        lineHeight: 1.4,
                      }}
                    >
                      {record.title}
                    </div>

                    <div
                      style={{
                        fontSize: 13,
                        color: '#475569',
                        lineHeight: 1.5,
                        marginBottom: 10,
                        wordBreak: 'break-word',
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      {record.message}
                    </div>

                    <div
                      style={{
                        background: '#f8fafc',
                        borderRadius: 8,
                        padding: '6px 10px',
                        marginBottom: 10,
                        border: '1px solid #f1f5f9',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginBottom: 3 }}>
                        <span style={{ color: '#0284c7' }}>
                          Đã xem: {record.deliveredCount}/{record.totalTargets} ({deliveredPct}%)
                        </span>
                        <span style={{ color: '#10b981' }}>
                          Phản hồi: {record.respondedCount}/{record.totalTargets} ({respondedPct}%)
                        </span>
                      </div>
                      <Progress percent={deliveredPct} size="small" showInfo={false} strokeColor="#0284c7" />
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div>
                        {record.targetType === 'ALL' ? (
                          <Tag color="cyan" icon={<TeamOutlined />} style={{ margin: 0 }}>
                            Tất cả NV
                          </Tag>
                        ) : (
                          <Tag color="purple" icon={<UserOutlined />} style={{ margin: 0 }}>
                            {record.totalTargets} NV
                          </Tag>
                        )}
                      </div>

                      <Space size={6}>
                        <Button
                          type="primary"
                          ghost
                          size="small"
                          icon={<EyeOutlined />}
                          onClick={() => setSelectedBroadcastId(record.id)}
                        >
                          Chi tiết
                        </Button>
                        {record.status === 'ACTIVE' ? (
                          <Popconfirm
                            title="Dừng phát thông báo?"
                            okText="Dừng ngay"
                            cancelText="Hủy"
                            okButtonProps={{ danger: true }}
                            onConfirm={() => cancelMutation.mutate(record.id)}
                          >
                            <Button danger size="small" icon={<StopOutlined />}>
                              Dừng
                            </Button>
                          </Popconfirm>
                        ) : null}
                      </Space>
                    </div>
                  </Card>
                );
              })
            )}
          </div>
        ) : (
          <Table
            dataSource={broadcastsQuery.data ?? []}
            columns={columns}
            rowKey="id"
            loading={broadcastsQuery.isLoading}
            pagination={{ pageSize: 8 }}
            scroll={{ x: 1110 }}
            locale={{ emptyText: <Empty description="Chưa có thông báo nào được tạo" /> }}
          />
        )}
      </Card>

      {/* CREATE BROADCAST MODAL */}
      <Modal
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <SendOutlined style={{ color: '#0975f7', fontSize: 17 }} />
            <span style={{ fontSize: 17, fontWeight: 700 }}>Soạn thông báo gửi nhân viên POS</span>
          </div>
        }
        open={createModalOpen}
        onCancel={() => setCreateModalOpen(false)}
        width={920}
        destroyOnClose
        style={{ top: 16, maxWidth: 'calc(100vw - 16px)' }}
        footer={[
          <Button key="cancel" onClick={() => setCreateModalOpen(false)}>
            Hủy bỏ
          </Button>,
          <Button
            key="submit"
            type="primary"
            icon={<SendOutlined />}
            loading={createMutation.isPending}
            onClick={() => form.submit()}
            style={{
              background: 'linear-gradient(135deg, #0975f7 0%, #0052cc 100%)',
              fontWeight: 600,
            }}
          >
            Bắn thông báo ngay
          </Button>,
        ]}
      >
        {/* Mobile/Tablet tab switcher: only displayed when screen < 992px */}
        {!isDesktop ? (
          <Segmented
            block
            value={modalTab}
            onChange={(val) => setModalTab(val as 'form' | 'preview')}
            options={[
              { label: '📝 Soạn thông báo', value: 'form' },
              { label: '👁️ Xem trước POS', value: 'preview' },
            ]}
            style={{ marginBottom: 16, marginTop: 4 }}
          />
        ) : null}

        <Row gutter={[24, 24]} style={{ marginTop: 8 }}>
          {/* Form Column: visible if desktop or activeTab is form */}
          {isDesktop || modalTab === 'form' ? (
            <Col xs={24} lg={13}>
              <Form
                form={form}
                layout="vertical"
                initialValues={{
                  priority: 'NORMAL',
                  targetType: 'ALL',
                  targetUserIds: [],
                }}
                onFinish={handleFinishCreate}
              >
                <Form.Item
                  name="title"
                  label={<strong>Tiêu đề thông báo</strong>}
                  rules={[{ required: true, message: 'Vui lòng nhập tiêu đề' }]}
                >
                  <Input
                    placeholder="VD: Họp giao ca, Thay đổi món mới, Thông báo khẩn..."
                    maxLength={150}
                    onChange={(e) => setPreviewTitle(e.target.value)}
                  />
                </Form.Item>

                <Form.Item
                  name="message"
                  label={<strong>Nội dung thông báo chi tiết</strong>}
                  rules={[{ required: true, message: 'Vui lòng nhập nội dung' }]}
                >
                  <Input.TextArea
                    rows={3}
                    placeholder="Nhập nội dung cần truyền đạt đến nhân viên..."
                    maxLength={1000}
                    showCount
                    onChange={(e) => setPreviewMessage(e.target.value)}
                  />
                </Form.Item>

                <Row gutter={12}>
                  <Col xs={24} sm={12}>
                    <Form.Item name="priority" label={<strong>Mức độ quan trọng</strong>}>
                      <Select
                        value={formPriority}
                        onChange={(val) => setFormPriority(val)}
                        options={[
                          { label: '🔵 Bình thường (Thông tin)', value: 'NORMAL' },
                          { label: '🟡 Quan trọng (Cần lưu ý)', value: 'IMPORTANT' },
                          { label: '🔴 Khẩn cấp (Yêu cầu đọc ngay)', value: 'URGENT' },
                        ]}
                      />
                    </Form.Item>
                  </Col>

                  <Col xs={24} sm={12}>
                    <Form.Item name="targetType" label={<strong>Đối tượng nhận</strong>}>
                      <Select
                        value={formTargetType}
                        onChange={(val) => setFormTargetType(val)}
                        options={[
                          { label: '👥 Toàn bộ nhân viên', value: 'ALL' },
                          { label: '🎯 Chọn nhân viên cụ thể', value: 'SPECIFIC' },
                        ]}
                      />
                    </Form.Item>
                  </Col>
                </Row>

                {formTargetType === 'SPECIFIC' ? (
                  <Form.Item
                    name="targetUserIds"
                    label={<strong>Chọn nhân viên nhận thông báo</strong>}
                    rules={[{ required: true, message: 'Vui lòng chọn ít nhất 1 nhân viên' }]}
                  >
                    <Select
                      mode="multiple"
                      placeholder="Chọn nhân viên..."
                      style={{ width: '100%' }}
                      options={(employeesQuery.data ?? []).map((emp) => ({
                        value: emp.id,
                        label: `${emp.displayName} (${emp.roleName}) - @${emp.username}`,
                      }))}
                    />
                  </Form.Item>
                ) : null}

                {/* SIMPLIFIED BUTTON BUILDER */}
                <div
                  style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 12,
                    padding: 14,
                    marginTop: 4,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 10,
                      flexWrap: 'wrap',
                      gap: 6,
                    }}
                  >
                    <div>
                      <span style={{ fontWeight: 600, fontSize: 13.5, color: '#0f172a' }}>
                        Nút phản hồi của nhân viên
                      </span>
                      <div style={{ fontSize: 12, color: '#64748b' }}>
                        Nhân viên bấm nút sẽ được lưu vào lịch sử theo dõi.
                      </div>
                    </div>
                    {!isCustomizingButtons ? (
                      <Button
                        type="link"
                        size="small"
                        style={{ padding: 0, fontSize: 12.5 }}
                        onClick={() => setIsCustomizingButtons(true)}
                      >
                        Tùy chỉnh nút khác
                      </Button>
                    ) : (
                      <Button
                        type="link"
                        size="small"
                        style={{ padding: 0, fontSize: 12.5 }}
                        onClick={() => {
                          setIsCustomizingButtons(false);
                          applyPreset(BUTTON_PRESETS[0]!.buttons);
                          setSelectedPresetId('ack');
                        }}
                      >
                        Quay lại mẫu sẵn
                      </Button>
                    )}
                  </div>

                  {!isCustomizingButtons ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {BUTTON_PRESETS.map((preset) => {
                        const isSelected = selectedPresetId === preset.id;
                        return (
                          <Tag.CheckableTag
                            key={preset.id}
                            checked={isSelected}
                            onChange={() => {
                              setSelectedPresetId(preset.id);
                              applyPreset(preset.buttons);
                            }}
                            style={{
                              padding: '5px 10px',
                              fontSize: 12.5,
                              borderRadius: 8,
                              border: isSelected ? '1px solid #0975f7' : '1px solid #cbd5e1',
                              background: isSelected ? '#eff6ff' : '#ffffff',
                              color: isSelected ? '#0975f7' : '#334155',
                              cursor: 'pointer',
                            }}
                          >
                            {preset.name}
                          </Tag.CheckableTag>
                        );
                      })}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {buttonsList.map((btn, idx) => (
                        <Card
                          key={btn.id || idx}
                          size="small"
                          style={{
                            borderRadius: 8,
                            border: '1px solid #e2e8f0',
                            background: '#ffffff',
                          }}
                          bodyStyle={{ padding: 10 }}
                        >
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                            <Input
                              style={{ minWidth: 120, flex: '2 1 140px' }}
                              placeholder="Tên nút (VD: Đã hiểu)"
                              value={btn.label}
                              maxLength={30}
                              onChange={(e) => handleButtonChange(idx, 'label', e.target.value)}
                            />
                            <Select
                              style={{ minWidth: 100, flex: '1 1 100px' }}
                              value={btn.style}
                              onChange={(val) => handleButtonChange(idx, 'style', val)}
                              options={[
                                { label: 'Xanh dương', value: 'primary' },
                                { label: 'Xanh lá', value: 'success' },
                                { label: 'Đỏ', value: 'danger' },
                                { label: 'Xám', value: 'default' },
                              ]}
                            />
                            <Select
                              style={{ minWidth: 110, flex: '1 1 110px' }}
                              value={btn.action}
                              onChange={(val) => handleButtonChange(idx, 'action', val)}
                              options={[
                                { label: 'Đóng popup', value: 'DISMISS' },
                                { label: 'Mở link web', value: 'LINK' },
                              ]}
                            />
                            {btn.action === 'LINK' ? (
                              <Input
                                style={{ minWidth: 140, flex: '2 1 160px' }}
                                placeholder="https://..."
                                value={btn.url ?? ''}
                                onChange={(e) => handleButtonChange(idx, 'url', e.target.value)}
                              />
                            ) : null}
                            <Button
                              type="text"
                              danger
                              icon={<DeleteOutlined />}
                              onClick={() => handleRemoveButton(idx)}
                              disabled={buttonsList.length <= 1}
                            />
                          </div>
                        </Card>
                      ))}

                      <Button
                        type="dashed"
                        icon={<PlusOutlined />}
                        onClick={handleAddButton}
                        disabled={buttonsList.length >= 5}
                        block
                        style={{ borderRadius: 8 }}
                      >
                        Thêm nút ({buttonsList.length}/5)
                      </Button>
                    </div>
                  )}
                </div>
              </Form>
            </Col>
          ) : null}

          {/* Preview Column: visible if desktop or activeTab is preview */}
          {isDesktop || modalTab === 'preview' ? (
            <Col xs={24} lg={11}>
              <div
                style={{
                  background: '#f8fafc',
                  borderRadius: 14,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  border: '1px dashed #cbd5e1',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingBottom: 6,
                    borderBottom: '1px solid #e2e8f0',
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#475569' }}>
                    MÔ PHỎNG POPUP TRÊN POS
                  </span>
                  <Tag color="blue" style={{ fontSize: 11 }}>Xem trước</Tag>
                </div>

                {/* Simulated Staff POS Card */}
                <div
                  style={{
                    background: '#ffffff',
                    borderRadius: 14,
                    overflow: 'hidden',
                    boxShadow: '0 4px 16px rgba(0,0,0,0.06)',
                    border: '1px solid #e2e8f0',
                    borderTop:
                      formPriority === 'URGENT'
                        ? '4px solid #ef4444'
                        : formPriority === 'IMPORTANT'
                          ? '4px solid #f59e0b'
                          : '4px solid #0975f7',
                  }}
                >
                  {/* Simulated Header */}
                  <div
                    style={{
                      padding: '14px 16px 10px',
                      background: '#ffffff',
                      borderBottom: '1px solid #f1f5f9',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: 6,
                      }}
                    >
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: 6,
                          fontSize: 11,
                          fontWeight: 600,
                          background:
                            formPriority === 'URGENT'
                              ? '#fef2f2'
                              : formPriority === 'IMPORTANT'
                                ? '#fffbeb'
                                : '#f1f5f9',
                          color:
                            formPriority === 'URGENT'
                              ? '#dc2626'
                              : formPriority === 'IMPORTANT'
                                ? '#b45309'
                                : '#475569',
                          border:
                            formPriority === 'URGENT'
                              ? '1px solid #fecaca'
                              : formPriority === 'IMPORTANT'
                                ? '1px solid #fde68a'
                                : '1px solid #e2e8f0',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        {formPriority === 'URGENT'
                          ? 'Khẩn cấp'
                          : formPriority === 'IMPORTANT'
                            ? 'Quan trọng'
                            : 'Thông báo'}
                      </span>
                      <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 500 }}>Vừa xong</span>
                    </div>
                    <h4 style={{ margin: 0, color: '#0f172a', fontSize: 15, fontWeight: 700, wordBreak: 'break-word' }}>
                      {previewTitle || 'Tiêu đề thông báo'}
                    </h4>
                  </div>

                  {/* Simulated Body */}
                  <div style={{ padding: '14px 16px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div
                      style={{
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: 10,
                        padding: 12,
                        fontSize: 13.5,
                        lineHeight: 1.55,
                        color: '#334155',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                        maxHeight: 160,
                        overflowY: 'auto',
                      }}
                    >
                      {previewMessage || 'Nội dung thông báo sẽ hiển thị tại đây...'}
                    </div>

                    {/* Simulated Action Buttons */}
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {buttonsList.map((btn, idx) => {
                        const bg =
                          btn.style === 'success'
                            ? '#10b981'
                            : btn.style === 'danger'
                              ? '#ef4444'
                              : btn.style === 'default'
                                ? '#ffffff'
                                : '#0975f7';
                        const textColor = btn.style === 'default' ? '#334155' : '#ffffff';
                        const border = btn.style === 'default' ? '1px solid #cbd5e1' : `1px solid ${bg}`;
                        return (
                          <div
                            key={idx}
                            style={{
                              flex: '1 1 100px',
                              minHeight: 38,
                              padding: '6px 10px',
                              borderRadius: 8,
                              background: bg,
                              color: textColor,
                              border,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 600,
                              fontSize: 13,
                              textAlign: 'center',
                              wordBreak: 'break-word',
                              gap: 6,
                            }}
                          >
                            {btn.action === 'LINK' ? <LinkOutlined /> : null}
                            <span style={{ lineHeight: 1.25 }}>{btn.label || 'Nút'}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </Col>
          ) : null}
        </Row>
      </Modal>

      {/* DETAIL & RECIPIENTS TRACKING MODAL */}
      <Modal
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <EyeOutlined style={{ color: '#0975f7', fontSize: 17 }} />
            <span style={{ fontSize: 17, fontWeight: 700 }}>
              Chi tiết thông báo & Theo dõi nhân viên phản hồi
            </span>
          </div>
        }
        open={Boolean(selectedBroadcastId)}
        onCancel={() => setSelectedBroadcastId(null)}
        footer={[
          <Button key="close" onClick={() => setSelectedBroadcastId(null)}>
            Đóng
          </Button>,
        ]}
        width={860}
        destroyOnClose
        style={{ top: 16, maxWidth: 'calc(100vw - 16px)' }}
      >
        {detailQuery.isLoading || !detailQuery.data ? (
          <div style={{ minHeight: 200, display: 'grid', placeItems: 'center' }}>
            <Spin tip="Đang tải dữ liệu theo dõi..." />
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Overview info card */}
            <Card
              bordered={false}
              style={{
                background: '#f8fafc',
                borderRadius: 12,
                border: '1px solid #e2e8f0',
              }}
              bodyStyle={{ padding: 14 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ flex: '1 1 300px', minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                    {renderPriorityTag(detailQuery.data.priority)}
                    <span style={{ fontSize: 12, color: '#64748b' }}>
                      Tạo lúc {formatDateTime(detailQuery.data.createdAt)} bởi {detailQuery.data.createdByName}
                    </span>
                  </div>
                  <Title level={5} style={{ margin: 0, color: '#0f172a', wordBreak: 'break-word' }}>
                    {detailQuery.data.title}
                  </Title>
                  <Paragraph style={{ margin: '6px 0 0', color: '#475569', whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 13.5 }}>
                    {detailQuery.data.message}
                  </Paragraph>
                </div>
                {detailQuery.data.status === 'ACTIVE' ? (
                  <Popconfirm
                    title="Dừng phát thông báo này?"
                    okText="Dừng ngay"
                    cancelText="Hủy"
                    okButtonProps={{ danger: true }}
                    onConfirm={() => cancelMutation.mutate(detailQuery.data!.id)}
                  >
                    <Button danger size="small" icon={<StopOutlined />}>
                      Dừng phát
                    </Button>
                  </Popconfirm>
                ) : (
                  <Tag color="default">Đã dừng phát</Tag>
                )}
              </div>
            </Card>

            {/* BUTTON CLICK BREAKDOWN STATS */}
            <div>
              <div style={{ fontWeight: 600, fontSize: 13.5, color: '#0f172a', marginBottom: 8 }}>
                Thống kê phản hồi theo nút bấm
              </div>
              <Row gutter={[10, 10]}>
                {detailQuery.data.buttonStats.map((b) => (
                  <Col xs={12} sm={8} key={b.buttonId}>
                    <Card
                      size="small"
                      style={{
                        borderRadius: 10,
                        background: '#ffffff',
                        border: '1px solid #e2e8f0',
                      }}
                      bodyStyle={{ padding: '10px 12px' }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 13, gap: 6 }}>
                        <span style={{ fontWeight: 600, color: '#1e293b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {b.label}
                        </span>
                        <span style={{ fontWeight: 700, color: '#0975f7', flexShrink: 0 }}>
                          {b.count} ({b.percentage}%)
                        </span>
                      </div>
                      <Progress percent={b.percentage} size="small" strokeColor="#0975f7" showInfo={false} />
                    </Card>
                  </Col>
                ))}
              </Row>
            </div>

            {/* RECIPIENT TRACKING TABLE */}
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 8,
                  flexWrap: 'wrap',
                  gap: 6,
                }}
              >
                <div style={{ fontWeight: 600, fontSize: 13.5, color: '#0f172a' }}>
                  Danh sách nhân viên & Trạng thái
                </div>
                <Space size={6}>
                  <Tag color="blue" style={{ margin: 0 }}>
                    Đã xem: {detailQuery.data.deliveredCount}/{detailQuery.data.totalTargets}
                  </Tag>
                  <Tag color="green" style={{ margin: 0 }}>
                    Đã bấm: {detailQuery.data.respondedCount}/{detailQuery.data.totalTargets}
                  </Tag>
                </Space>
              </div>

              <Table
                dataSource={detailQuery.data.recipients}
                rowKey="userId"
                pagination={{ pageSize: 6 }}
                scroll={{ x: 560 }}
                size="small"
                columns={[
                  {
                    title: 'Nhân viên',
                    key: 'staff',
                    width: 190,
                    render: (_: unknown, row) => (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Avatar size="small" style={{ background: '#0975f7', flexShrink: 0 }}>
                          {row.displayName.slice(0, 1).toUpperCase()}
                        </Avatar>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: 13, color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {row.displayName}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#64748b' }}>
                            @{row.username} • {row.roleName}
                          </div>
                        </div>
                      </div>
                    ),
                  },
                  {
                    title: 'Đã mở xem?',
                    dataIndex: 'deliveryStatus',
                    key: 'deliveryStatus',
                    width: 180,
                    render: (status: DeliveryStatus, row) => {
                      if (status === 'PENDING') {
                        return <Tag color="default">Chưa mở POS</Tag>;
                      }
                      return (
                        <Tooltip title={formatDateTime(row.deliveredAt)}>
                          <Tag
                            color="cyan"
                            icon={<CheckCircleOutlined />}
                            style={{
                              whiteSpace: 'normal',
                              height: 'auto',
                              padding: '3px 8px',
                              lineHeight: 1.3,
                            }}
                          >
                            Đã nhận lúc {formatDateTime(row.deliveredAt)}
                          </Tag>
                        </Tooltip>
                      );
                    },
                  },
                  {
                    title: 'Nút đã bấm',
                    key: 'responded',
                    width: 190,
                    render: (_: unknown, row) => {
                      if (row.deliveryStatus !== 'RESPONDED' || !row.clickedButtonLabel) {
                        return (
                          <Tag color="warning" icon={<ClockCircleOutlined />}>
                            Chưa bấm nút
                          </Tag>
                        );
                      }
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <Tag
                            color="green"
                            icon={<CheckCircleOutlined />}
                            style={{
                              whiteSpace: 'normal',
                              height: 'auto',
                              padding: '3px 8px',
                              lineHeight: 1.3,
                            }}
                          >
                            Đã bấm: <strong>{row.clickedButtonLabel}</strong>
                          </Tag>
                          <span style={{ fontSize: 11, color: '#64748b', paddingLeft: 4 }}>
                            {formatDateTime(row.respondedAt)}
                          </span>
                        </div>
                      );
                    },
                  },
                ]}
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
