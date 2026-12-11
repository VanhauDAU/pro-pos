import { describe, expect, it } from 'vitest';
import {
  broadcastButtonSchema,
  createStaffBroadcastSchema,
  posBroadcastRespondSchema,
  storeBroadcastSettingsSchema,
  updateStoreBroadcastSettingsSchema,
} from '../../src/contracts/staff-broadcast';

describe('Staff Broadcast Contracts & Validation', () => {
  it('validates a correct broadcast payload for all employees', () => {
    const input = {
      title: 'Họp giao ca đầu tuần',
      message: 'Toàn bộ nhân viên lưu ý tập trung lúc 8h00 tại sảnh chính.',
      priority: 'IMPORTANT',
      targetType: 'ALL',
      targetUserIds: [],
      buttons: [
        {
          id: 'ack',
          label: 'Đã hiểu',
          style: 'primary',
          action: 'DISMISS',
        },
      ],
    };

    const parsed = createStaffBroadcastSchema.parse(input);
    expect(parsed.title).toBe('Họp giao ca đầu tuần');
    expect(parsed.priority).toBe('IMPORTANT');
    expect(parsed.targetType).toBe('ALL');
    expect(parsed.buttons).toHaveLength(1);
    expect(parsed.buttons[0]?.label).toBe('Đã hiểu');
  });

  it('validates specific employee targeting requires at least one user ID', () => {
    const invalidInput = {
      title: 'Đổi ca trực',
      message: 'Vui lòng kiểm tra lịch trực mới.',
      priority: 'NORMAL',
      targetType: 'SPECIFIC',
      targetUserIds: [],
    };

    expect(() => createStaffBroadcastSchema.parse(invalidInput)).toThrow(
      'Vui lòng chọn ít nhất một nhân viên nhận thông báo',
    );

    const validInput = {
      ...invalidInput,
      targetUserIds: ['user-1', 'user-2'],
    };

    const parsed = createStaffBroadcastSchema.parse(validInput);
    expect(parsed.targetType).toBe('SPECIFIC');
    expect(parsed.targetUserIds).toEqual(['user-1', 'user-2']);
  });

  it('supports custom multi-button configurations', () => {
    const input = {
      title: 'Xác nhận hỗ trợ ca tối',
      message: 'Quán đang đông khách, bạn có thể tăng ca tối nay từ 18h - 22h không?',
      priority: 'URGENT',
      targetType: 'ALL',
      buttons: [
        {
          id: 'accept',
          label: 'Đồng ý nhận ca',
          style: 'success',
          action: 'DISMISS',
        },
        {
          id: 'decline',
          label: 'Bận không thể nhận',
          style: 'danger',
          action: 'DISMISS',
        },
        {
          id: 'view_schedule',
          label: 'Xem lịch trực',
          style: 'default',
          action: 'LINK',
          url: 'https://example.com/schedule',
        },
      ],
    };

    const parsed = createStaffBroadcastSchema.parse(input);
    expect(parsed.buttons).toHaveLength(3);
    expect(parsed.buttons[0]?.style).toBe('success');
    expect(parsed.buttons[1]?.style).toBe('danger');
    expect(parsed.buttons[2]?.action).toBe('LINK');
    expect(parsed.buttons[2]?.url).toBe('https://example.com/schedule');
  });

  it('validates button labels and id constraints', () => {
    expect(() =>
      broadcastButtonSchema.parse({
        id: '',
        label: 'OK',
      }),
    ).toThrow();

    expect(() =>
      broadcastButtonSchema.parse({
        id: 'btn-1',
        label: 'A'.repeat(51),
      }),
    ).toThrow();
  });

  it('validates pos response payload', () => {
    const valid = posBroadcastRespondSchema.parse({
      buttonId: 'btn-accept',
      buttonLabel: 'Đồng ý nhận ca',
    });
    expect(valid.buttonId).toBe('btn-accept');
    expect(valid.buttonLabel).toBe('Đồng ý nhận ca');

    expect(() =>
      posBroadcastRespondSchema.parse({
        buttonId: '',
        buttonLabel: 'Label',
      }),
    ).toThrow();
  });

  it('validates store broadcast settings and update schemas', () => {
    const defaultSettings = storeBroadcastSettingsSchema.parse({});
    expect(defaultSettings).toEqual({
      defaultPriority: 'NORMAL',
      defaultDisplayMode: 'MODAL_AND_TOAST',
      defaultSoundMode: 'DEFAULT',
      defaultEnableVibration: true,
      defaultSendPush: true,
      defaultAutoDismissSeconds: null,
    });

    // Update with prefixed fields
    const updatedPrefixed = updateStoreBroadcastSettingsSchema.parse({
      defaultPriority: 'URGENT',
      defaultDisplayMode: 'TOAST_ONLY',
      defaultSoundMode: 'ALARM',
      defaultEnableVibration: false,
      defaultSendPush: false,
      defaultAutoDismissSeconds: 30,
    });
    expect(updatedPrefixed.defaultPriority).toBe('URGENT');
    expect(updatedPrefixed.defaultDisplayMode).toBe('TOAST_ONLY');
    expect(updatedPrefixed.defaultSoundMode).toBe('ALARM');
    expect(updatedPrefixed.defaultEnableVibration).toBe(false);
    expect(updatedPrefixed.defaultSendPush).toBe(false);
    expect(updatedPrefixed.defaultAutoDismissSeconds).toBe(30);

    // Update with unprefixed fields
    const updatedUnprefixed = updateStoreBroadcastSettingsSchema.parse({
      priority: 'IMPORTANT',
      displayMode: 'MODAL_BLOCKING',
      soundMode: 'CHIME',
      enableVibration: true,
      sendPush: true,
      autoDismissSeconds: null,
    });
    expect(updatedUnprefixed.priority).toBe('IMPORTANT');
    expect(updatedUnprefixed.displayMode).toBe('MODAL_BLOCKING');
    expect(updatedUnprefixed.soundMode).toBe('CHIME');
    expect(updatedUnprefixed.autoDismissSeconds).toBeNull();

    // Partial update
    const emptyUpdate = updateStoreBroadcastSettingsSchema.parse({});
    expect(emptyUpdate).toEqual({});
  });
});
