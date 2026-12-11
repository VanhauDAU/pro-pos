import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { MaintenanceService } from '@server/services/maintenance-service';
import { OwnerInvoiceRepository } from '@server/repositories/owner-invoice-repository';
import { RETENTION_COMMAND_TABLES } from '@server/repositories/maintenance-repository';

describe('Database Retention Cleanup Maintenance', () => {
  it('applies per-data retention while preserving permanent and active data', async () => {
    const now = Date.now();
    const twentyDaysAgo = now - 20 * 24 * 60 * 60 * 1000;
    const tenDaysAgo = now - 10 * 24 * 60 * 60 * 1000;
    const twoDaysAgo = now - 2 * 24 * 60 * 60 * 1000;
    const inTwoDays = now + 2 * 24 * 60 * 60 * 1000;

    const storeId = `store-cleanup-test-${Math.random().toString(36).slice(2, 8)}`;
    const userId = `user-cleanup-test-${Math.random().toString(36).slice(2, 8)}`;

    // Create minimal store and user for foreign key integrity
    await env.DB.prepare(
      `INSERT INTO stores (id, name, status, created_at, updated_at)
       VALUES (?, ?, 'ACTIVE', ?, ?)`,
    )
      .bind(storeId, 'Store Cleanup Test', now, now)
      .run();

    await env.DB.prepare(
      `INSERT INTO users (id, username, display_name, status, created_at, updated_at)
       VALUES (?, ?, 'User Cleanup Test', 'ACTIVE', ?, ?)`,
    )
      .bind(userId, `user_${Math.random().toString(36).slice(2, 6)}`, now, now)
      .run();

    // 1. Operational audit expires after 7 days; security audit is permanent.
    const oldAuditId = `audit-old-${Math.random().toString(36).slice(2, 8)}`;
    const newAuditId = `audit-new-${Math.random().toString(36).slice(2, 8)}`;
    const permanentAuditId = `audit-permanent-${Math.random().toString(36).slice(2, 8)}`;

    await env.DB.prepare(
      `INSERT INTO audit_logs (id, store_id, actor_user_id, action, entity_type, entity_id, request_id, created_at)
       VALUES (?, ?, ?, 'ORDER_ITEM_UPDATED', 'ORDER', ?, 'req-1', ?)`,
    )
      .bind(oldAuditId, storeId, userId, userId, tenDaysAgo)
      .run();

    await env.DB.prepare(
      `INSERT INTO audit_logs (id, store_id, actor_user_id, action, entity_type, entity_id, request_id, created_at)
       VALUES (?, ?, ?, 'ORDER_ITEM_UPDATED', 'ORDER', ?, 'req-2', ?)`,
    )
      .bind(newAuditId, storeId, userId, userId, twoDaysAgo)
      .run();

    await env.DB.prepare(
      `INSERT INTO audit_logs (id, store_id, actor_user_id, action, entity_type, entity_id, request_id, created_at)
       VALUES (?, ?, ?, 'ROLE_PERMISSIONS_UPDATED', 'ROLE', ?, 'req-permanent', ?)`,
    )
      .bind(permanentAuditId, storeId, userId, userId, twentyDaysAgo)
      .run();

    // 2. Staff notification events: 1 expired old, 1 active
    const oldNotifId = `notif-old-${Math.random().toString(36).slice(2, 8)}`;
    const newNotifId = `notif-new-${Math.random().toString(36).slice(2, 8)}`;

    await env.DB.prepare(
      `INSERT INTO staff_notification_events (
         id, store_id, source_type, source_id, event_type, status,
         order_id, table_id, table_name_snapshot, area_name_snapshot,
         summary, created_at, expires_at
       ) VALUES (?, ?, 'GUEST_ORDER', ?, 'QR_ORDER', 'EXPIRED', 'ord-1', 'tbl-1', 'Bàn 1', 'Tầng 1', 'Đơn cũ', ?, ?)`,
    )
      .bind(oldNotifId, storeId, `src-old-${Math.random()}`, tenDaysAgo, tenDaysAgo + 3600_000)
      .run();

    await env.DB.prepare(
      `INSERT INTO staff_notification_events (
         id, store_id, source_type, source_id, event_type, status,
         order_id, table_id, table_name_snapshot, area_name_snapshot,
         summary, created_at, expires_at
       ) VALUES (?, ?, 'GUEST_ORDER', ?, 'QR_ORDER', 'OPEN', 'ord-2', 'tbl-1', 'Bàn 1', 'Tầng 1', 'Đơn mới', ?, ?)`,
    )
      .bind(newNotifId, storeId, `src-new-${Math.random()}`, twoDaysAgo, inTwoDays)
      .run();

    // 3. Published realtime expires after 7 days; unpublished events never do.
    const oldRtId = `rt-old-${Math.random().toString(36).slice(2, 8)}`;
    const newRtId = `rt-new-${Math.random().toString(36).slice(2, 8)}`;
    const pendingRtId = `rt-pending-${Math.random().toString(36).slice(2, 8)}`;

    await env.DB.prepare(
      `INSERT INTO realtime_events (
         event_id, store_id, sequence, schema_version, event_type,
         aggregate_type, aggregate_id, aggregate_version, request_id,
         topics_json, data_json, occurred_at, published_at
       ) VALUES (?, ?, 1001, 1, 'pos.order.created', 'ORDER', 'ord-1', 1, 'req-1', '[]', '{}', ?, ?)`,
    )
      .bind(oldRtId, storeId, tenDaysAgo, tenDaysAgo)
      .run();

    await env.DB.prepare(
      `INSERT INTO realtime_events (
         event_id, store_id, sequence, schema_version, event_type,
         aggregate_type, aggregate_id, aggregate_version, request_id,
         topics_json, data_json, occurred_at, published_at
       ) VALUES (?, ?, 1002, 1, 'pos.order.created', 'ORDER', 'ord-2', 1, 'req-2', '[]', '{}', ?, ?)`,
    )
      .bind(newRtId, storeId, twoDaysAgo, twoDaysAgo)
      .run();

    await env.DB.prepare(
      `INSERT INTO realtime_events (
         event_id, store_id, sequence, schema_version, event_type,
         aggregate_type, aggregate_id, aggregate_version, request_id,
         topics_json, data_json, occurred_at, published_at
       ) VALUES (?, ?, 1003, 1, 'pos.order.changed', 'ORDER', 'ord-pending', 1, 'req-pending', '[]', '{}', ?, NULL)`,
    )
      .bind(pendingRtId, storeId, twentyDaysAgo)
      .run();

    // 4. Auth sessions: 1 revoked old (10 days), 1 active
    const oldSessionId = `sess-old-${Math.random().toString(36).slice(2, 8)}`;
    const referencedSessionId = `sess-ref-${Math.random().toString(36).slice(2, 8)}`;
    const newSessionId = `sess-new-${Math.random().toString(36).slice(2, 8)}`;

    await env.DB.prepare(
      `INSERT INTO auth_sessions (
         id, token_hash, user_id, store_id, session_kind, status,
         credential_version, expires_at, idle_expires_at, last_seen_at, created_at, revoked_at
       ) VALUES (?, ?, ?, ?, 'OWNER', 'REVOKED', 1, ?, ?, ?, ?, ?)`,
    )
      .bind(
        oldSessionId,
        `hash-${Math.random()}`,
        userId,
        storeId,
        tenDaysAgo,
        tenDaysAgo,
        tenDaysAgo,
        tenDaysAgo,
        tenDaysAgo,
      )
      .run();

    await env.DB.prepare(
      `INSERT INTO auth_sessions (
         id, token_hash, user_id, store_id, session_kind, status,
         credential_version, expires_at, idle_expires_at, last_seen_at, created_at, revoked_at
       ) VALUES (?, ?, ?, ?, 'OWNER', 'REVOKED', 1, ?, ?, ?, ?, ?)`,
    )
      .bind(
        referencedSessionId,
        `hash-${Math.random()}`,
        userId,
        storeId,
        tenDaysAgo,
        tenDaysAgo,
        tenDaysAgo,
        tenDaysAgo,
        tenDaysAgo,
      )
      .run();
    await env.DB.prepare(
      `INSERT INTO audit_logs
       (id, store_id, actor_user_id, actor_session_id, action, entity_type,
        entity_id, request_id, created_at)
       VALUES (?, ?, ?, ?, 'USER_LOGIN', 'USER', ?, 'retained-session-audit', ?)`,
    )
      .bind(crypto.randomUUID(), storeId, userId, referencedSessionId, userId, twoDaysAgo)
      .run();

    await env.DB.prepare(
      `INSERT INTO auth_sessions (
         id, token_hash, user_id, store_id, session_kind, status,
         credential_version, expires_at, idle_expires_at, last_seen_at, created_at
       ) VALUES (?, ?, ?, ?, 'OWNER', 'ACTIVE', 1, ?, ?, ?, ?)`,
    )
      .bind(newSessionId, `hash-${Math.random()}`, userId, storeId, inTwoDays, inTwoDays, now, now)
      .run();

    // 5. Login attempts: 1 old, 1 fresh
    const oldAttemptKey = `attempt-old-${Math.random().toString(36).slice(2, 8)}`;
    const newAttemptKey = `attempt-new-${Math.random().toString(36).slice(2, 8)}`;

    await env.DB.prepare(
      `INSERT INTO login_attempts (scope, subject_key, failure_count, window_started_at, updated_at)
       VALUES ('EMPLOYEE_PIN', ?, 1, ?, ?)`,
    )
      .bind(oldAttemptKey, tenDaysAgo, tenDaysAgo)
      .run();

    await env.DB.prepare(
      `INSERT INTO login_attempts (scope, subject_key, failure_count, window_started_at, updated_at)
       VALUES ('EMPLOYEE_PIN', ?, 1, ?, ?)`,
    )
      .bind(newAttemptKey, now, now)
      .run();

    // 6. Area, Table, Product, Orders, Guest Orders, and Service Requests
    const areaId = `area-${Math.random().toString(36).slice(2, 8)}`;
    const tableId1 = `tbl-1-${Math.random().toString(36).slice(2, 8)}`;
    const tableId2 = `tbl-2-${Math.random().toString(36).slice(2, 8)}`;
    const prodId = `prod-${Math.random().toString(36).slice(2, 8)}`;
    const varId = `var-${Math.random().toString(36).slice(2, 8)}`;
    const qrCodeId = `qr-${Math.random().toString(36).slice(2, 8)}`;
    const session1Id = `gsess-1-${Math.random().toString(36).slice(2, 8)}`;
    const session2Id = `gsess-2-${Math.random().toString(36).slice(2, 8)}`;
    const referencedGuestSessionId = `gsess-ref-${Math.random().toString(36).slice(2, 8)}`;
    const paidOrderId = `ord-paid-${Math.random().toString(36).slice(2, 8)}`;
    const openOrderId = `ord-open-${Math.random().toString(36).slice(2, 8)}`;
    const timeSess1Id = `tsess-1-${Math.random().toString(36).slice(2, 8)}`;
    const timeSess2Id = `tsess-2-${Math.random().toString(36).slice(2, 8)}`;
    const paidGuestReqId = `greq-paid-${Math.random().toString(36).slice(2, 8)}`;
    const freshPaidGuestReqId = `greq-paid-fresh-${Math.random().toString(36).slice(2, 8)}`;
    const openGuestReqId = `greq-open-${Math.random().toString(36).slice(2, 8)}`;
    const paidServiceReqId = `sreq-paid-${Math.random().toString(36).slice(2, 8)}`;
    const freshPaidServiceReqId = `sreq-paid-fresh-${Math.random().toString(36).slice(2, 8)}`;
    const openServiceReqId = `sreq-open-${Math.random().toString(36).slice(2, 8)}`;

    const timeProdId = `time-prod-${Math.random().toString(36).slice(2, 8)}`;

    await env.DB.prepare(
      `INSERT INTO areas (id, store_id, name, status, created_at, updated_at) VALUES (?, ?, 'Area 1', 'ACTIVE', ?, ?)`,
    )
      .bind(areaId, storeId, now, now)
      .run();

    await env.DB.prepare(
      `INSERT INTO products (id, store_id, name, product_type, status, created_at, updated_at) VALUES (?, ?, 'Prod 1', 'QUANTITY', 'ACTIVE', ?, ?)`,
    )
      .bind(prodId, storeId, now, now)
      .run();

    await env.DB.prepare(
      `INSERT INTO products (id, store_id, name, product_type, status, created_at, updated_at) VALUES (?, ?, 'Time Prod', 'TIME', 'ACTIVE', ?, ?)`,
    )
      .bind(timeProdId, storeId, now, now)
      .run();

    await env.DB.prepare(
      `INSERT INTO product_variants (id, store_id, product_id, display_code, name, sale_price, cost_price, prompt_price, status, created_at, updated_at)
       VALUES (?, ?, ?, 'VAR-1', 'Default', 50000, 20000, 0, 'ACTIVE', ?, ?)`,
    )
      .bind(varId, storeId, prodId, now, now)
      .run();

    await env.DB.prepare(
      `INSERT INTO service_tables (id, store_id, area_id, time_product_id, name, status, version, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'Bàn 1', 'AVAILABLE', 1, ?, ?)`,
    )
      .bind(tableId1, storeId, areaId, timeProdId, now, now)
      .run();

    await env.DB.prepare(
      `INSERT INTO service_tables (id, store_id, area_id, time_product_id, name, status, version, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'Bàn 2', 'AVAILABLE', 1, ?, ?)`,
    )
      .bind(tableId2, storeId, areaId, timeProdId, now, now)
      .run();

    await env.DB.prepare(
      `INSERT INTO table_qr_codes (id, store_id, table_id, token_hash, version, enabled, created_by, created_at, rotated_at)
       VALUES (?, ?, ?, 'hash1', 1, 1, ?, ?, ?)`,
    )
      .bind(qrCodeId, storeId, tableId1, userId, now, now)
      .run();

    await env.DB.prepare(
      `INSERT INTO orders (id, store_id, table_id, status, version, opened_by, opened_at, created_at, updated_at)
       VALUES (?, ?, ?, 'PAID', 1, ?, ?, ?, ?)`,
    )
      .bind(paidOrderId, storeId, tableId1, userId, twoDaysAgo, twoDaysAgo, twoDaysAgo)
      .run();

    await env.DB.prepare(
      `INSERT INTO orders (id, store_id, table_id, status, version, opened_by, opened_at, created_at, updated_at)
       VALUES (?, ?, ?, 'OPEN', 1, ?, ?, ?, ?)`,
    )
      .bind(openOrderId, storeId, tableId2, userId, twoDaysAgo, twoDaysAgo, twoDaysAgo)
      .run();

    await env.DB.prepare(
      `INSERT INTO time_sessions (id, store_id, order_id, table_id, time_product_id, status, started_at, paused_seconds, pricing_snapshot_json, pricing_version, opened_by, updated_at)
       VALUES (?, ?, ?, ?, ?, 'RUNNING', ?, 0, '{}', 1, ?, ?)`,
    )
      .bind(timeSess1Id, storeId, paidOrderId, tableId1, timeProdId, twoDaysAgo, userId, twoDaysAgo)
      .run();

    await env.DB.prepare(
      `INSERT INTO time_sessions (id, store_id, order_id, table_id, time_product_id, status, started_at, paused_seconds, pricing_snapshot_json, pricing_version, opened_by, updated_at)
       VALUES (?, ?, ?, ?, ?, 'RUNNING', ?, 0, '{}', 1, ?, ?)`,
    )
      .bind(timeSess2Id, storeId, openOrderId, tableId2, timeProdId, twoDaysAgo, userId, twoDaysAgo)
      .run();

    await env.DB.prepare(
      `INSERT INTO guest_order_sessions (id, secret_hash, store_id, table_id, time_session_id, qr_code_id, status, created_at, last_seen_at, expires_at)
       VALUES (?, 'sec-1', ?, ?, ?, ?, 'ACTIVE', ?, ?, ?)`,
    )
      .bind(session1Id, storeId, tableId1, timeSess1Id, qrCodeId, twoDaysAgo, twoDaysAgo, inTwoDays)
      .run();

    await env.DB.prepare(
      `INSERT INTO guest_order_sessions (id, secret_hash, store_id, table_id, time_session_id, qr_code_id, status, created_at, last_seen_at, expires_at)
       VALUES (?, 'sec-2', ?, ?, ?, ?, 'ACTIVE', ?, ?, ?)`,
    )
      .bind(session2Id, storeId, tableId2, timeSess2Id, qrCodeId, twoDaysAgo, twoDaysAgo, inTwoDays)
      .run();

    await env.DB.prepare(
      `INSERT INTO guest_order_sessions (id, secret_hash, store_id, table_id, time_session_id, qr_code_id, status, created_at, last_seen_at, expires_at)
       VALUES (?, 'sec-ref', ?, ?, ?, ?, 'EXPIRED', ?, ?, ?)`,
    )
      .bind(
        referencedGuestSessionId,
        storeId,
        tableId2,
        timeSess2Id,
        qrCodeId,
        tenDaysAgo,
        tenDaysAgo,
        tenDaysAgo,
      )
      .run();
    await env.DB.prepare(
      `INSERT INTO guest_order_requests
       (id, store_id, guest_session_id, table_id, time_session_id, order_id,
        status, client_request_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'PENDING', 'client-retained-session', ?)`,
    )
      .bind(
        crypto.randomUUID(),
        storeId,
        referencedGuestSessionId,
        tableId2,
        timeSess2Id,
        openOrderId,
        twoDaysAgo,
      )
      .run();

    // Guest order request on PAID order (ACCEPTED 10 days ago -> must be cleaned up)
    await env.DB.prepare(
      `INSERT INTO guest_order_requests (id, store_id, guest_session_id, table_id, time_session_id, order_id, status, client_request_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'ACCEPTED', 'client-1', ?)`,
    )
      .bind(paidGuestReqId, storeId, session1Id, tableId1, timeSess1Id, paidOrderId, tenDaysAgo)
      .run();

    await env.DB.prepare(
      `INSERT INTO guest_order_request_items (id, store_id, request_id, product_id, variant_id, product_name_snapshot, unit_price_snapshot, quantity_milli, gross_line_total, created_at)
       VALUES ('gri-1', ?, ?, ?, ?, 'Prod 1', 50000, 1000, 50000, ?)`,
    )
      .bind(storeId, paidGuestReqId, prodId, varId, tenDaysAgo)
      .run();

    // A recently accepted request is retained for the full 7-day window, even if its order closed.
    await env.DB.prepare(
      `INSERT INTO guest_order_requests (id, store_id, guest_session_id, table_id, time_session_id, order_id, status, client_request_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'ACCEPTED', 'client-fresh-paid', ?)`,
    )
      .bind(
        freshPaidGuestReqId,
        storeId,
        session1Id,
        tableId1,
        timeSess1Id,
        paidOrderId,
        twoDaysAgo,
      )
      .run();

    // Guest order request on OPEN order (ACCEPTED 2 days ago -> must be PRESERVED)
    await env.DB.prepare(
      `INSERT INTO guest_order_requests (id, store_id, guest_session_id, table_id, time_session_id, order_id, status, client_request_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'ACCEPTED', 'client-2', ?)`,
    )
      .bind(openGuestReqId, storeId, session2Id, tableId2, timeSess2Id, openOrderId, twoDaysAgo)
      .run();

    await env.DB.prepare(
      `INSERT INTO guest_order_request_items (id, store_id, request_id, product_id, variant_id, product_name_snapshot, unit_price_snapshot, quantity_milli, gross_line_total, created_at)
       VALUES ('gri-2', ?, ?, ?, ?, 'Prod 1', 50000, 1000, 50000, ?)`,
    )
      .bind(storeId, openGuestReqId, prodId, varId, twoDaysAgo)
      .run();

    // Service request on PAID order (COMPLETED 10 days ago -> must be cleaned up)
    await env.DB.prepare(
      `INSERT INTO service_requests (id, store_id, table_id, time_session_id, order_id, guest_session_id, type, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'CHECKOUT_REQUEST', 'COMPLETED', ?)`,
    )
      .bind(paidServiceReqId, storeId, tableId1, timeSess1Id, paidOrderId, session1Id, tenDaysAgo)
      .run();

    await env.DB.prepare(
      `INSERT INTO service_requests (id, store_id, table_id, time_session_id, order_id, guest_session_id, type, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'CALL_STAFF', 'COMPLETED', ?)`,
    )
      .bind(
        freshPaidServiceReqId,
        storeId,
        tableId1,
        timeSess1Id,
        paidOrderId,
        session1Id,
        twoDaysAgo,
      )
      .run();

    // Service request on OPEN order (OPEN 2 days ago -> must be PRESERVED)
    await env.DB.prepare(
      `INSERT INTO service_requests (id, store_id, table_id, time_session_id, order_id, guest_session_id, type, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'CALL_STAFF', 'OPEN', ?)`,
    )
      .bind(openServiceReqId, storeId, tableId2, timeSess2Id, openOrderId, session2Id, twoDaysAgo)
      .run();

    const cleanupIds = {
      oldSave: crypto.randomUUID(),
      freshSave: crypto.randomUUID(),
      oldRealtimeBatch: crypto.randomUUID(),
      freshRealtimeBatch: crypto.randomUUID(),
      oldImport: crypto.randomUUID(),
      freshImport: crypto.randomUUID(),
      oldSnapshot: crypto.randomUUID(),
      freshSnapshot: crypto.randomUUID(),
      activeSnapshot: crypto.randomUUID(),
      oldTableOpen: crypto.randomUUID(),
      freshTableOpen: crypto.randomUUID(),
      oldCallBatch: crypto.randomUUID(),
      activeCallBatch: crypto.randomUUID(),
      oldTakeawayCommand: crypto.randomUUID(),
      freshTakeawayCommand: crypto.randomUUID(),
      oldTakeawayOrder: crypto.randomUUID(),
      freshTakeawayOrder: crypto.randomUUID(),
      oldPrintJob: crypto.randomUUID(),
      freshPrintJob: crypto.randomUUID(),
      oldQueuedPrintJob: crypto.randomUUID(),
      oldClaimedPrintJob: crypto.randomUUID(),
      oldPrintingPrintJob: crypto.randomUUID(),
      activeAgent: crypto.randomUUID(),
      oldPairing: crypto.randomUUID(),
      freshPairing: crypto.randomUUID(),
    };
    await env.DB.prepare(
      `INSERT INTO print_agents (
         id, store_id, device_name, agent_secret_hash, printer_role, created_at, updated_at
       ) VALUES (?, ?, 'Cashier Printer', 'hash', 'receipt', ?, ?)`,
    )
      .bind(cleanupIds.activeAgent, storeId, tenDaysAgo, tenDaysAgo)
      .run();

    await env.DB.prepare(
      `INSERT INTO print_agent_pairings (
         session_id, pairing_code, store_id, agent_id, agent_secret, status, expires_at, created_at
       ) VALUES (?, '111222', ?, ?, 'secret', 'APPROVED', ?, ?)`,
    )
      .bind(cleanupIds.oldPairing, storeId, cleanupIds.activeAgent, tenDaysAgo, tenDaysAgo)
      .run();

    await env.DB.prepare(
      `INSERT INTO print_agent_pairings (
         session_id, pairing_code, status, expires_at, created_at
       ) VALUES (?, '333444', 'PENDING', ?, ?)`,
    )
      .bind(cleanupIds.freshPairing, twoDaysAgo + 300000, twoDaysAgo)
      .run();

    await env.DB.prepare(
      `INSERT INTO print_jobs (
         id, store_id, idempotency_key, document_type, document_id, printer_role,
         status, attempt_count, created_at, completed_at
       ) VALUES (?, ?, 'idemp-old-pj', 'order', ?, 'receipt', 'COMPLETED', 1, ?, ?)`,
    )
      .bind(cleanupIds.oldPrintJob, storeId, paidOrderId, twentyDaysAgo, twentyDaysAgo)
      .run();

    await env.DB.prepare(
      `INSERT INTO print_jobs (
         id, store_id, idempotency_key, document_type, document_id, printer_role,
         status, attempt_count, created_at
       ) VALUES (?, ?, 'idemp-fresh-pj', 'order', ?, 'receipt', 'QUEUED', 0, ?)`,
    )
      .bind(cleanupIds.freshPrintJob, storeId, openOrderId, twoDaysAgo)
      .run();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO print_jobs (
           id, store_id, idempotency_key, document_type, document_id, printer_role,
           status, attempt_count, created_at
         ) VALUES (?, ?, ?, 'order', ?, 'receipt', 'QUEUED', 0, ?)`,
      ).bind(
        cleanupIds.oldQueuedPrintJob,
        storeId,
        `idemp-${cleanupIds.oldQueuedPrintJob}`,
        openOrderId,
        twentyDaysAgo,
      ),
      env.DB.prepare(
        `INSERT INTO print_jobs (
           id, store_id, idempotency_key, document_type, document_id, printer_role,
           status, attempt_count, created_at, claimed_at
         ) VALUES (?, ?, ?, 'order', ?, 'receipt', 'CLAIMED', 0, ?, ?)`,
      ).bind(
        cleanupIds.oldClaimedPrintJob,
        storeId,
        `idemp-${cleanupIds.oldClaimedPrintJob}`,
        openOrderId,
        twentyDaysAgo,
        twentyDaysAgo,
      ),
      env.DB.prepare(
        `INSERT INTO print_jobs (
           id, store_id, idempotency_key, document_type, document_id, printer_role,
           status, attempt_count, created_at, printing_at
         ) VALUES (?, ?, ?, 'order', ?, 'receipt', 'PRINTING', 1, ?, ?)`,
      ).bind(
        cleanupIds.oldPrintingPrintJob,
        storeId,
        `idemp-${cleanupIds.oldPrintingPrintJob}`,
        openOrderId,
        twentyDaysAgo,
        twentyDaysAgo,
      ),
    ]);
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO pos_save_commands
           (id, store_id, order_id, payload_hash, response_json, created_at, completed_at)
           VALUES (?, ?, ?, 'old-hash', '{}', ?, ?)`,
      ).bind(cleanupIds.oldSave, storeId, paidOrderId, tenDaysAgo, tenDaysAgo),
      env.DB.prepare(
        `INSERT INTO pos_save_commands
           (id, store_id, order_id, payload_hash, response_json, created_at, completed_at)
           VALUES (?, ?, ?, 'fresh-hash', '{}', ?, ?)`,
      ).bind(cleanupIds.freshSave, storeId, openOrderId, twoDaysAgo, twoDaysAgo),
      env.DB.prepare(
        `INSERT INTO realtime_batch_contexts (store_id, command_id, order_id, created_at)
           VALUES (?, ?, ?, ?)`,
      ).bind(storeId, cleanupIds.oldRealtimeBatch, paidOrderId, tenDaysAgo),
      env.DB.prepare(
        `INSERT INTO realtime_batch_contexts (store_id, command_id, order_id, created_at)
           VALUES (?, ?, ?, ?)`,
      ).bind(storeId, cleanupIds.freshRealtimeBatch, openOrderId, twoDaysAgo),
      env.DB.prepare(
        `INSERT INTO catalog_import_commands
           (id, store_id, idempotency_key, payload_hash, result_json, created_at)
           VALUES (?, ?, ?, 'old-import-hash', '{}', ?)`,
      ).bind(cleanupIds.oldImport, storeId, cleanupIds.oldImport, tenDaysAgo),
      env.DB.prepare(
        `INSERT INTO catalog_import_commands
           (id, store_id, idempotency_key, payload_hash, result_json, created_at)
           VALUES (?, ?, ?, 'fresh-import-hash', '{}', ?)`,
      ).bind(cleanupIds.freshImport, storeId, cleanupIds.freshImport, twoDaysAgo),
      env.DB.prepare(
        `INSERT INTO payment_snapshots
           (id, store_id, order_id, order_type, order_version, command_id, quote_json,
            status, created_at, consumed_at)
           VALUES (?, ?, ?, 'DINE_IN', 1, ?, '{}', 'CONSUMED', ?, ?)`,
      ).bind(
        cleanupIds.oldSnapshot,
        storeId,
        paidOrderId,
        cleanupIds.oldSnapshot,
        twentyDaysAgo,
        twentyDaysAgo,
      ),
      env.DB.prepare(
        `INSERT INTO payment_snapshots
           (id, store_id, order_id, order_type, order_version, command_id, quote_json,
            status, created_at, consumed_at)
           VALUES (?, ?, ?, 'DINE_IN', 1, ?, '{}', 'CONSUMED', ?, ?)`,
      ).bind(
        cleanupIds.freshSnapshot,
        storeId,
        paidOrderId,
        cleanupIds.freshSnapshot,
        twoDaysAgo,
        twoDaysAgo,
      ),
      env.DB.prepare(
        `INSERT INTO payment_snapshots
           (id, store_id, order_id, order_type, order_version, command_id, quote_json,
            status, created_at)
           VALUES (?, ?, ?, 'DINE_IN', 1, ?, '{}', 'ACTIVE', ?)`,
      ).bind(
        cleanupIds.activeSnapshot,
        storeId,
        openOrderId,
        cleanupIds.activeSnapshot,
        tenDaysAgo,
      ),
      env.DB.prepare(
        `INSERT INTO table_open_requests
           (id, store_id, table_id, qr_code_id, status, created_at, handled_at, handled_by)
           VALUES (?, ?, ?, ?, 'COMPLETED', ?, ?, ?)`,
      ).bind(cleanupIds.oldTableOpen, storeId, tableId1, qrCodeId, tenDaysAgo, tenDaysAgo, userId),
      env.DB.prepare(
        `INSERT INTO table_open_requests
           (id, store_id, table_id, qr_code_id, status, created_at, handled_at, handled_by)
           VALUES (?, ?, ?, ?, 'COMPLETED', ?, ?, ?)`,
      ).bind(
        cleanupIds.freshTableOpen,
        storeId,
        tableId1,
        qrCodeId,
        twoDaysAgo,
        twoDaysAgo,
        userId,
      ),
    ]);
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO order_call_batches
           (id, store_id, order_id, order_type, sequence_no, actor_user_id, request_id, created_at)
           VALUES (?, ?, ?, 'DINE_IN', 1, ?, ?, ?)`,
      ).bind(
        cleanupIds.oldCallBatch,
        storeId,
        paidOrderId,
        userId,
        `request-${cleanupIds.oldCallBatch}`,
        tenDaysAgo,
      ),
      env.DB.prepare(
        `INSERT INTO order_call_batches
           (id, store_id, order_id, order_type, sequence_no, actor_user_id, request_id, created_at)
           VALUES (?, ?, ?, 'DINE_IN', 1, ?, ?, ?)`,
      ).bind(
        cleanupIds.activeCallBatch,
        storeId,
        openOrderId,
        userId,
        `request-${cleanupIds.activeCallBatch}`,
        tenDaysAgo,
      ),
    ]);
    await env.DB.batch(
      [cleanupIds.oldCallBatch, cleanupIds.activeCallBatch].map((batchId) =>
        env.DB.prepare(
          `INSERT INTO order_call_batch_entries
             (id, store_id, batch_id, order_id, change_type, product_id, product_type,
              product_name_snapshot, unit_price_snapshot, before_quantity_milli,
              delta_quantity_milli, after_quantity_milli, created_at)
             VALUES (?, ?, ?, ?, 'ADD', ?, 'QUANTITY', 'Prod 1', 50000, 0, 1000, 1000, ?)`,
        ).bind(
          crypto.randomUUID(),
          storeId,
          batchId,
          batchId === cleanupIds.oldCallBatch ? paidOrderId : openOrderId,
          prodId,
          tenDaysAgo,
        ),
      ),
    );
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO create_takeaway_order_commands
           (id, store_id, order_id, display_code, note, actor_user_id, request_id, issued_at, business_day)
           VALUES (?, ?, ?, 'CLN-OLD', NULL, ?, ?, ?, '20260801')`,
      ).bind(
        cleanupIds.oldTakeawayCommand,
        storeId,
        cleanupIds.oldTakeawayOrder,
        userId,
        `request-${cleanupIds.oldTakeawayCommand}`,
        tenDaysAgo,
      ),
      env.DB.prepare(
        `INSERT INTO create_takeaway_order_commands
           (id, store_id, order_id, display_code, note, actor_user_id, request_id, issued_at, business_day)
           VALUES (?, ?, ?, 'CLN-NEW', NULL, ?, ?, ?, '20260820')`,
      ).bind(
        cleanupIds.freshTakeawayCommand,
        storeId,
        cleanupIds.freshTakeawayOrder,
        userId,
        `request-${cleanupIds.freshTakeawayCommand}`,
        twoDaysAgo,
      ),
    ]);

    // Execute the canonical retention policy.
    const service = new MaintenanceService(env);
    const result = await service.runRetentionCleanup();

    expect(result.policy).toMatchObject({
      operationalAuditDays: 7,
      posSaveCommandDays: 7,
      publishedRealtimeDays: 7,
      staffNotificationDays: 3,
      terminalPrintJobDays: 14,
      paymentSnapshotDays: 14,
    });
    expect(result.totalDeleted).toBeGreaterThanOrEqual(7);
    expect(result.tables['audit_logs']).toBeGreaterThanOrEqual(1);
    expect(result.tables['staff_notification_events']).toBeGreaterThanOrEqual(1);
    expect(result.tables['realtime_events']).toBeGreaterThanOrEqual(1);
    expect(result.tables['auth_sessions']).toBeGreaterThanOrEqual(1);
    expect(result.tables['login_attempts']).toBeGreaterThanOrEqual(1);
    expect(result.tables['guest_order_requests']).toBeGreaterThanOrEqual(1);
    expect(result.tables['service_requests']).toBeGreaterThanOrEqual(1);
    expect(result.tables['table_open_requests']).toBeGreaterThanOrEqual(1);
    expect(result.tables['payment_snapshots']).toBeGreaterThanOrEqual(1);
    expect(result.tables['pos_save_commands']).toBeGreaterThanOrEqual(1);
    expect(result.tables['realtime_batch_contexts']).toBeGreaterThanOrEqual(1);
    expect(result.tables['catalog_import_commands']).toBeGreaterThanOrEqual(1);
    expect(result.tables['order_call_batches']).toBeGreaterThanOrEqual(1);
    expect(result.tables['order_call_batch_entries']).toBeGreaterThanOrEqual(1);
    expect(result.tables['create_takeaway_order_commands']).toBeGreaterThanOrEqual(1);
    expect(result.tables['print_agent_pairings']).toBeGreaterThanOrEqual(1);
    for (const commandTable of RETENTION_COMMAND_TABLES) {
      expect(result.tables).toHaveProperty(commandTable);
    }

    // Verify Old / Completed order requests are DELETED
    const oldAudit = await env.DB.prepare('SELECT id FROM audit_logs WHERE id = ?')
      .bind(oldAuditId)
      .first();
    expect(oldAudit).toBeNull();

    const permanentAudit = await env.DB.prepare('SELECT id FROM audit_logs WHERE id = ?')
      .bind(permanentAuditId)
      .first();
    expect(permanentAudit).not.toBeNull();

    const oldNotif = await env.DB.prepare('SELECT id FROM staff_notification_events WHERE id = ?')
      .bind(oldNotifId)
      .first();
    expect(oldNotif).toBeNull();

    const oldRt = await env.DB.prepare('SELECT event_id FROM realtime_events WHERE event_id = ?')
      .bind(oldRtId)
      .first();
    expect(oldRt).toBeNull();

    const pendingRt = await env.DB.prepare(
      'SELECT event_id FROM realtime_events WHERE event_id = ?',
    )
      .bind(pendingRtId)
      .first();
    expect(pendingRt).not.toBeNull();

    const oldSess = await env.DB.prepare('SELECT id FROM auth_sessions WHERE id = ?')
      .bind(oldSessionId)
      .first();
    expect(oldSess).toBeNull();

    const oldAttempt = await env.DB.prepare(
      'SELECT subject_key FROM login_attempts WHERE subject_key = ?',
    )
      .bind(oldAttemptKey)
      .first();
    expect(oldAttempt).toBeNull();

    const paidGuestReq = await env.DB.prepare('SELECT id FROM guest_order_requests WHERE id = ?')
      .bind(paidGuestReqId)
      .first();
    expect(paidGuestReq).toBeNull();

    const paidServiceReq = await env.DB.prepare('SELECT id FROM service_requests WHERE id = ?')
      .bind(paidServiceReqId)
      .first();
    expect(paidServiceReq).toBeNull();

    await Promise.all(
      (
        [
          ['pos_save_commands', cleanupIds.oldSave],
          ['catalog_import_commands', cleanupIds.oldImport],
          ['payment_snapshots', cleanupIds.oldSnapshot],
          ['table_open_requests', cleanupIds.oldTableOpen],
          ['order_call_batches', cleanupIds.oldCallBatch],
          ['create_takeaway_order_commands', cleanupIds.oldTakeawayCommand],
          ['print_jobs', cleanupIds.oldPrintJob],
        ] as const
      ).map(async ([table, id]) => {
        const deleted = await env.DB.prepare(`SELECT 1 AS found FROM ${table} WHERE id = ?`)
          .bind(id)
          .first();
        expect(deleted).toBeNull();
      }),
    );
    expect(
      await env.DB.prepare(
        'SELECT 1 AS found FROM realtime_batch_contexts WHERE store_id = ? AND command_id = ?',
      )
        .bind(storeId, cleanupIds.oldRealtimeBatch)
        .first(),
    ).toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 AS found FROM print_agent_pairings WHERE session_id = ?')
        .bind(cleanupIds.oldPairing)
        .first(),
    ).toBeNull();
    expect(
      await env.DB.prepare('SELECT id FROM takeaway_orders WHERE id = ?')
        .bind(cleanupIds.oldTakeawayOrder)
        .first(),
    ).not.toBeNull();

    // Verify New / Active order requests are PRESERVED
    const newAudit = await env.DB.prepare('SELECT id FROM audit_logs WHERE id = ?')
      .bind(newAuditId)
      .first();
    expect(newAudit).not.toBeNull();

    const newNotif = await env.DB.prepare('SELECT id FROM staff_notification_events WHERE id = ?')
      .bind(newNotifId)
      .first();
    expect(newNotif).not.toBeNull();

    const newRt = await env.DB.prepare('SELECT event_id FROM realtime_events WHERE event_id = ?')
      .bind(newRtId)
      .first();
    expect(newRt).not.toBeNull();

    const newSess = await env.DB.prepare('SELECT id FROM auth_sessions WHERE id = ?')
      .bind(newSessionId)
      .first();
    expect(newSess).not.toBeNull();

    const referencedSession = await env.DB.prepare('SELECT id FROM auth_sessions WHERE id = ?')
      .bind(referencedSessionId)
      .first();
    expect(referencedSession).not.toBeNull();

    const referencedGuestSession = await env.DB.prepare(
      'SELECT id FROM guest_order_sessions WHERE id = ?',
    )
      .bind(referencedGuestSessionId)
      .first();
    expect(referencedGuestSession).not.toBeNull();

    const newAttempt = await env.DB.prepare(
      'SELECT subject_key FROM login_attempts WHERE subject_key = ?',
    )
      .bind(newAttemptKey)
      .first();
    expect(newAttempt).not.toBeNull();

    const openGuestReq = await env.DB.prepare('SELECT id FROM guest_order_requests WHERE id = ?')
      .bind(openGuestReqId)
      .first();
    expect(openGuestReq).not.toBeNull();

    const openServiceReq = await env.DB.prepare('SELECT id FROM service_requests WHERE id = ?')
      .bind(openServiceReqId)
      .first();
    expect(openServiceReq).not.toBeNull();

    const freshPaidGuestReq = await env.DB.prepare(
      'SELECT id FROM guest_order_requests WHERE id = ?',
    )
      .bind(freshPaidGuestReqId)
      .first();
    expect(freshPaidGuestReq).not.toBeNull();

    const freshPaidServiceReq = await env.DB.prepare('SELECT id FROM service_requests WHERE id = ?')
      .bind(freshPaidServiceReqId)
      .first();
    expect(freshPaidServiceReq).not.toBeNull();

    await Promise.all(
      (
        [
          ['pos_save_commands', cleanupIds.freshSave],
          ['catalog_import_commands', cleanupIds.freshImport],
          ['payment_snapshots', cleanupIds.freshSnapshot],
          ['payment_snapshots', cleanupIds.activeSnapshot],
          ['table_open_requests', cleanupIds.freshTableOpen],
          ['order_call_batches', cleanupIds.activeCallBatch],
          ['create_takeaway_order_commands', cleanupIds.freshTakeawayCommand],
          ['print_jobs', cleanupIds.freshPrintJob],
          ['print_jobs', cleanupIds.oldQueuedPrintJob],
          ['print_jobs', cleanupIds.oldClaimedPrintJob],
          ['print_jobs', cleanupIds.oldPrintingPrintJob],
        ] as const
      ).map(async ([table, id]) => {
        const retained = await env.DB.prepare(`SELECT 1 AS found FROM ${table} WHERE id = ?`)
          .bind(id)
          .first();
        expect(retained).not.toBeNull();
      }),
    );
    expect(
      await env.DB.prepare(
        'SELECT 1 AS found FROM realtime_batch_contexts WHERE store_id = ? AND command_id = ?',
      )
        .bind(storeId, cleanupIds.freshRealtimeBatch)
        .first(),
    ).not.toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 AS found FROM print_agent_pairings WHERE session_id = ?')
        .bind(cleanupIds.freshPairing)
        .first(),
    ).not.toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 AS found FROM print_agents WHERE id = ?')
        .bind(cleanupIds.activeAgent)
        .first(),
    ).not.toBeNull();
  });

  it('uses the UNIQUE autoindex for cursor replay after dropping the duplicate index', async () => {
    const indexes = await env.DB.prepare('PRAGMA index_list(realtime_events)').all<{
      name: string;
      origin: string;
    }>();
    expect(indexes.results.map((index) => index.name)).not.toContain(
      'idx_realtime_events_store_sequence',
    );

    const plan = await env.DB.prepare(
      `EXPLAIN QUERY PLAN
       SELECT event_id, sequence
       FROM realtime_events
       WHERE store_id = ? AND sequence > ?
       ORDER BY sequence ASC
       LIMIT ?`,
    )
      .bind('query-plan-store', 0, 500)
      .all<{ detail: string }>();
    expect(plan.results.map((row) => row.detail).join('\n')).toMatch(
      /sqlite_autoindex_realtime_events_\d+/,
    );
  });

  it('verifies all retention invariants, orphan call batch cleanup and root-cause fix (TEST 1 - 18)', async () => {
    const now = Date.now();
    const tenDaysAgo = now - 10 * 24 * 60 * 60 * 1000;
    const twentyDaysAgo = now - 20 * 24 * 60 * 60 * 1000;
    const twoDaysAgo = now - 2 * 24 * 60 * 60 * 1000;

    const storeId = `store-hardening-${Math.random().toString(36).slice(2, 8)}`;
    const userId = `user-hardening-${Math.random().toString(36).slice(2, 8)}`;

    await env.DB.prepare(
      `INSERT INTO stores (id, name, status, created_at, updated_at) VALUES (?, 'Store Hardening', 'ACTIVE', ?, ?)`,
    )
      .bind(storeId, now, now)
      .run();

    await env.DB.prepare(
      `INSERT INTO users (id, username, display_name, status, created_at, updated_at) VALUES (?, 'user_hardening', 'Hardening User', 'ACTIVE', ?, ?)`,
    )
      .bind(userId, now, now)
      .run();

    const areaId = `area-hard-${Math.random().toString(36).slice(2, 8)}`;
    const prodId = `prod-hard-${Math.random().toString(36).slice(2, 8)}`;

    await env.DB.prepare(
      `INSERT INTO areas (id, store_id, name, status, created_at, updated_at) VALUES (?, ?, 'Area Hardening', 'ACTIVE', ?, ?)`,
    )
      .bind(areaId, storeId, now, now)
      .run();

    await env.DB.prepare(
      `INSERT INTO products (id, store_id, name, product_type, status, created_at, updated_at) VALUES (?, ?, 'Prod Hardening', 'QUANTITY', 'ACTIVE', ?, ?)`,
    )
      .bind(prodId, storeId, now, now)
      .run();

    const timeProdId = `time-hard-${Math.random().toString(36).slice(2, 8)}`;

    await env.DB.prepare(
      `INSERT INTO products (id, store_id, name, product_type, status, created_at, updated_at) VALUES (?, ?, 'Time Hardening', 'TIME', 'ACTIVE', ?, ?)`,
    )
      .bind(timeProdId, storeId, now, now)
      .run();

    const tableId1 = `tbl-1-${Math.random().toString(36).slice(2, 8)}`;
    const tableId2 = `tbl-2-${Math.random().toString(36).slice(2, 8)}`;
    const tableId3 = `tbl-3-${Math.random().toString(36).slice(2, 8)}`;
    const tableId4 = `tbl-4-${Math.random().toString(36).slice(2, 8)}`;
    const tableId5 = `tbl-5-${Math.random().toString(36).slice(2, 8)}`;
    const tableIdDel = `tbl-del-${Math.random().toString(36).slice(2, 8)}`;

    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO service_tables (id, store_id, area_id, time_product_id, name, status, version, created_at, updated_at) VALUES (?, ?, ?, ?, 'Table 1', 'AVAILABLE', 1, ?, ?)`,
      ).bind(tableId1, storeId, areaId, timeProdId, now, now),
      env.DB.prepare(
        `INSERT INTO service_tables (id, store_id, area_id, time_product_id, name, status, version, created_at, updated_at) VALUES (?, ?, ?, ?, 'Table 2', 'AVAILABLE', 1, ?, ?)`,
      ).bind(tableId2, storeId, areaId, timeProdId, now, now),
      env.DB.prepare(
        `INSERT INTO service_tables (id, store_id, area_id, time_product_id, name, status, version, created_at, updated_at) VALUES (?, ?, ?, ?, 'Table 3', 'AVAILABLE', 1, ?, ?)`,
      ).bind(tableId3, storeId, areaId, timeProdId, now, now),
      env.DB.prepare(
        `INSERT INTO service_tables (id, store_id, area_id, time_product_id, name, status, version, created_at, updated_at) VALUES (?, ?, ?, ?, 'Table 4', 'AVAILABLE', 1, ?, ?)`,
      ).bind(tableId4, storeId, areaId, timeProdId, now, now),
      env.DB.prepare(
        `INSERT INTO service_tables (id, store_id, area_id, time_product_id, name, status, version, created_at, updated_at) VALUES (?, ?, ?, ?, 'Table 5', 'AVAILABLE', 1, ?, ?)`,
      ).bind(tableId5, storeId, areaId, timeProdId, now, now),
      env.DB.prepare(
        `INSERT INTO service_tables (id, store_id, area_id, time_product_id, name, status, version, created_at, updated_at) VALUES (?, ?, ?, ?, 'Table Del', 'AVAILABLE', 1, ?, ?)`,
      ).bind(tableIdDel, storeId, areaId, timeProdId, now, now),
    ]);

    // Order IDs for TEST 1 - TEST 5
    const ordPaidId = `ord-paid-${crypto.randomUUID()}`;
    const ordCancelledId = `ord-cancel-${crypto.randomUUID()}`;
    const ordOpenId = `ord-open-${crypto.randomUUID()}`;
    const ordPaymentPendingId = `ord-pp-${crypto.randomUUID()}`;
    const ordFreshPaidId = `ord-fresh-paid-${crypto.randomUUID()}`;

    // Insert orders
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO orders (id, store_id, table_id, status, version, opened_by, opened_at, created_at, updated_at)
         VALUES (?, ?, ?, 'PAID', 1, ?, ?, ?, ?)`,
      ).bind(ordPaidId, storeId, tableId1, userId, tenDaysAgo, tenDaysAgo, tenDaysAgo),
      env.DB.prepare(
        `INSERT INTO orders (id, store_id, table_id, status, version, opened_by, opened_at, created_at, updated_at)
         VALUES (?, ?, ?, 'CANCELLED', 1, ?, ?, ?, ?)`,
      ).bind(ordCancelledId, storeId, tableId2, userId, tenDaysAgo, tenDaysAgo, tenDaysAgo),
      env.DB.prepare(
        `INSERT INTO orders (id, store_id, table_id, status, version, opened_by, opened_at, created_at, updated_at)
         VALUES (?, ?, ?, 'OPEN', 1, ?, ?, ?, ?)`,
      ).bind(ordOpenId, storeId, tableId3, userId, tenDaysAgo, tenDaysAgo, tenDaysAgo),
      env.DB.prepare(
        `INSERT INTO orders (id, store_id, table_id, status, version, opened_by, opened_at, created_at, updated_at)
         VALUES (?, ?, ?, 'PAYMENT_PENDING', 1, ?, ?, ?, ?)`,
      ).bind(ordPaymentPendingId, storeId, tableId4, userId, tenDaysAgo, tenDaysAgo, tenDaysAgo),
      env.DB.prepare(
        `INSERT INTO orders (id, store_id, table_id, status, version, opened_by, opened_at, created_at, updated_at)
         VALUES (?, ?, ?, 'PAID', 1, ?, ?, ?, ?)`,
      ).bind(ordFreshPaidId, storeId, tableId5, userId, twoDaysAgo, twoDaysAgo, twoDaysAgo),
    ]);

    // Batch IDs
    const batch1PaidOld = `batch-1-paid-old-${crypto.randomUUID()}`;
    const batch2CancelledOld = `batch-2-cancel-old-${crypto.randomUUID()}`;
    const batch3OpenOld = `batch-3-open-old-${crypto.randomUUID()}`;
    const batch4PPOld = `batch-4-pp-old-${crypto.randomUUID()}`;
    const batch5PaidFresh = `batch-5-paid-fresh-${crypto.randomUUID()}`;
    const batch6OrphanDineIn = `batch-6-orphan-di-${crypto.randomUUID()}`;
    const batch7OrphanTakeaway = `batch-7-orphan-ta-${crypto.randomUUID()}`;

    const nonExistentOrderId1 = `ord-missing-1-${crypto.randomUUID()}`;
    const nonExistentOrderId2 = `ord-missing-2-${crypto.randomUUID()}`;

    // Insert call batches
    await env.DB.batch([
      // TEST 1: Old call batch + PAID parent
      env.DB.prepare(
        `INSERT INTO order_call_batches (id, store_id, order_id, order_type, sequence_no, actor_user_id, request_id, created_at)
         VALUES (?, ?, ?, 'DINE_IN', 1, ?, ?, ?)`,
      ).bind(batch1PaidOld, storeId, ordPaidId, userId, `req-${batch1PaidOld}`, tenDaysAgo),
      // TEST 2: Old call batch + CANCELLED parent
      env.DB.prepare(
        `INSERT INTO order_call_batches (id, store_id, order_id, order_type, sequence_no, actor_user_id, request_id, created_at)
         VALUES (?, ?, ?, 'DINE_IN', 1, ?, ?, ?)`,
      ).bind(
        batch2CancelledOld,
        storeId,
        ordCancelledId,
        userId,
        `req-${batch2CancelledOld}`,
        tenDaysAgo,
      ),
      // TEST 3: Old call batch + OPEN parent
      env.DB.prepare(
        `INSERT INTO order_call_batches (id, store_id, order_id, order_type, sequence_no, actor_user_id, request_id, created_at)
         VALUES (?, ?, ?, 'DINE_IN', 1, ?, ?, ?)`,
      ).bind(batch3OpenOld, storeId, ordOpenId, userId, `req-${batch3OpenOld}`, tenDaysAgo),
      // TEST 4: Old call batch + PAYMENT_PENDING parent
      env.DB.prepare(
        `INSERT INTO order_call_batches (id, store_id, order_id, order_type, sequence_no, actor_user_id, request_id, created_at)
         VALUES (?, ?, ?, 'DINE_IN', 1, ?, ?, ?)`,
      ).bind(batch4PPOld, storeId, ordPaymentPendingId, userId, `req-${batch4PPOld}`, tenDaysAgo),
      // TEST 5: Fresh call batch + PAID parent
      env.DB.prepare(
        `INSERT INTO order_call_batches (id, store_id, order_id, order_type, sequence_no, actor_user_id, request_id, created_at)
         VALUES (?, ?, ?, 'DINE_IN', 1, ?, ?, ?)`,
      ).bind(
        batch5PaidFresh,
        storeId,
        ordFreshPaidId,
        userId,
        `req-${batch5PaidFresh}`,
        twoDaysAgo,
      ),
      // TEST 6: Old orphan DINE_IN call batch
      env.DB.prepare(
        `INSERT INTO order_call_batches (id, store_id, order_id, order_type, sequence_no, actor_user_id, request_id, created_at)
         VALUES (?, ?, ?, 'DINE_IN', 1, ?, ?, ?)`,
      ).bind(
        batch6OrphanDineIn,
        storeId,
        nonExistentOrderId1,
        userId,
        `req-${batch6OrphanDineIn}`,
        tenDaysAgo,
      ),
      // TEST 7: Old orphan TAKEAWAY call batch
      env.DB.prepare(
        `INSERT INTO order_call_batches (id, store_id, order_id, order_type, sequence_no, actor_user_id, request_id, created_at)
         VALUES (?, ?, ?, 'TAKEAWAY', 1, ?, ?, ?)`,
      ).bind(
        batch7OrphanTakeaway,
        storeId,
        nonExistentOrderId2,
        userId,
        `req-${batch7OrphanTakeaway}`,
        tenDaysAgo,
      ),
    ]);

    // Insert entries for each batch
    const entryIds = {
      e1: crypto.randomUUID(),
      e2: crypto.randomUUID(),
      e3: crypto.randomUUID(),
      e4: crypto.randomUUID(),
      e5: crypto.randomUUID(),
      e6: crypto.randomUUID(),
      e7: crypto.randomUUID(),
    };

    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO order_call_batch_entries (id, store_id, batch_id, order_id, change_type, product_id, product_type, product_name_snapshot, unit_price_snapshot, before_quantity_milli, delta_quantity_milli, after_quantity_milli, created_at)
         VALUES (?, ?, ?, ?, 'ADD', ?, 'QUANTITY', 'Prod', 10000, 0, 1000, 1000, ?)`,
      ).bind(entryIds.e1, storeId, batch1PaidOld, ordPaidId, prodId, tenDaysAgo),
      env.DB.prepare(
        `INSERT INTO order_call_batch_entries (id, store_id, batch_id, order_id, change_type, product_id, product_type, product_name_snapshot, unit_price_snapshot, before_quantity_milli, delta_quantity_milli, after_quantity_milli, created_at)
         VALUES (?, ?, ?, ?, 'ADD', ?, 'QUANTITY', 'Prod', 10000, 0, 1000, 1000, ?)`,
      ).bind(entryIds.e2, storeId, batch2CancelledOld, ordCancelledId, prodId, tenDaysAgo),
      env.DB.prepare(
        `INSERT INTO order_call_batch_entries (id, store_id, batch_id, order_id, change_type, product_id, product_type, product_name_snapshot, unit_price_snapshot, before_quantity_milli, delta_quantity_milli, after_quantity_milli, created_at)
         VALUES (?, ?, ?, ?, 'ADD', ?, 'QUANTITY', 'Prod', 10000, 0, 1000, 1000, ?)`,
      ).bind(entryIds.e3, storeId, batch3OpenOld, ordOpenId, prodId, tenDaysAgo),
      env.DB.prepare(
        `INSERT INTO order_call_batch_entries (id, store_id, batch_id, order_id, change_type, product_id, product_type, product_name_snapshot, unit_price_snapshot, before_quantity_milli, delta_quantity_milli, after_quantity_milli, created_at)
         VALUES (?, ?, ?, ?, 'ADD', ?, 'QUANTITY', 'Prod', 10000, 0, 1000, 1000, ?)`,
      ).bind(entryIds.e4, storeId, batch4PPOld, ordPaymentPendingId, prodId, tenDaysAgo),
      env.DB.prepare(
        `INSERT INTO order_call_batch_entries (id, store_id, batch_id, order_id, change_type, product_id, product_type, product_name_snapshot, unit_price_snapshot, before_quantity_milli, delta_quantity_milli, after_quantity_milli, created_at)
         VALUES (?, ?, ?, ?, 'ADD', ?, 'QUANTITY', 'Prod', 10000, 0, 1000, 1000, ?)`,
      ).bind(entryIds.e5, storeId, batch5PaidFresh, ordFreshPaidId, prodId, twoDaysAgo),
      env.DB.prepare(
        `INSERT INTO order_call_batch_entries (id, store_id, batch_id, order_id, change_type, product_id, product_type, product_name_snapshot, unit_price_snapshot, before_quantity_milli, delta_quantity_milli, after_quantity_milli, created_at)
         VALUES (?, ?, ?, ?, 'ADD', ?, 'QUANTITY', 'Prod', 10000, 0, 1000, 1000, ?)`,
      ).bind(entryIds.e6, storeId, batch6OrphanDineIn, nonExistentOrderId1, prodId, tenDaysAgo),
      env.DB.prepare(
        `INSERT INTO order_call_batch_entries (id, store_id, batch_id, order_id, change_type, product_id, product_type, product_name_snapshot, unit_price_snapshot, before_quantity_milli, delta_quantity_milli, after_quantity_milli, created_at)
         VALUES (?, ?, ?, ?, 'ADD', ?, 'QUANTITY', 'Prod', 10000, 0, 1000, 1000, ?)`,
      ).bind(entryIds.e7, storeId, batch7OrphanTakeaway, nonExistentOrderId2, prodId, tenDaysAgo),
    ]);

    // TEST 9 & 10: ORDER_BATCH_SAVED and Security Audit Logs
    const oldOrderBatchSavedAuditId = `audit-obs-old-${crypto.randomUUID()}`;
    const freshOrderBatchSavedAuditId = `audit-obs-fresh-${crypto.randomUUID()}`;
    const oldRevenueReportViewAuditId = `audit-report-view-old-${crypto.randomUUID()}`;
    const securityAuditId = `audit-sec-${crypto.randomUUID()}`;

    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO audit_logs (id, store_id, actor_user_id, action, entity_type, entity_id, request_id, created_at)
         VALUES (?, ?, ?, 'ORDER_BATCH_SAVED', 'ORDER', ?, 'req-obs-1', ?)`,
      ).bind(oldOrderBatchSavedAuditId, storeId, userId, ordPaidId, tenDaysAgo),
      env.DB.prepare(
        `INSERT INTO audit_logs (id, store_id, actor_user_id, action, entity_type, entity_id, request_id, created_at)
         VALUES (?, ?, ?, 'ORDER_BATCH_SAVED', 'ORDER', ?, 'req-obs-2', ?)`,
      ).bind(freshOrderBatchSavedAuditId, storeId, userId, ordOpenId, twoDaysAgo),
      env.DB.prepare(
        `INSERT INTO audit_logs (id, store_id, actor_user_id, action, entity_type, entity_id, request_id, created_at)
         VALUES (?, ?, ?, 'REVENUE_REPORT_VIEWED', 'REVENUE_REPORT', 'OVERVIEW', 'req-report-view-1', ?)`,
      ).bind(oldRevenueReportViewAuditId, storeId, userId, tenDaysAgo),
      env.DB.prepare(
        `INSERT INTO audit_logs (id, store_id, actor_user_id, action, entity_type, entity_id, request_id, created_at)
         VALUES (?, ?, ?, 'STORE_SETTINGS_UPDATED', 'STORE', ?, 'req-sec-1', ?)`,
      ).bind(securityAuditId, storeId, userId, storeId, twentyDaysAgo),
    ]);

    // TEST 11 & 12: Realtime published vs unpublished
    const rtPublishedOldId = `rt-pub-old-${crypto.randomUUID()}`;
    const rtUnpublishedOldId = `rt-unpub-old-${crypto.randomUUID()}`;

    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO realtime_events (event_id, store_id, sequence, schema_version, event_type, aggregate_type, aggregate_id, aggregate_version, request_id, topics_json, data_json, occurred_at, published_at)
         VALUES (?, ?, 2001, 1, 'pos.order.created', 'ORDER', ?, 1, 'req-rt-1', '[]', '{}', ?, ?)`,
      ).bind(rtPublishedOldId, storeId, ordPaidId, tenDaysAgo, tenDaysAgo),
      env.DB.prepare(
        `INSERT INTO realtime_events (event_id, store_id, sequence, schema_version, event_type, aggregate_type, aggregate_id, aggregate_version, request_id, topics_json, data_json, occurred_at, published_at)
         VALUES (?, ?, 2002, 1, 'pos.order.created', 'ORDER', ?, 1, 'req-rt-2', '[]', '{}', ?, NULL)`,
      ).bind(rtUnpublishedOldId, storeId, ordOpenId, twentyDaysAgo),
    ]);

    // TEST 13 & 14: Payment snapshots consumed vs active
    const snapConsumedOldId = `snap-cons-old-${crypto.randomUUID()}`;
    const snapActiveOldId = `snap-act-old-${crypto.randomUUID()}`;

    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO payment_snapshots (id, store_id, order_id, order_type, order_version, command_id, quote_json, status, created_at, consumed_at)
         VALUES (?, ?, ?, 'DINE_IN', 1, ?, '{}', 'CONSUMED', ?, ?)`,
      ).bind(
        snapConsumedOldId,
        storeId,
        ordPaidId,
        snapConsumedOldId,
        twentyDaysAgo,
        twentyDaysAgo,
      ),
      env.DB.prepare(
        `INSERT INTO payment_snapshots (id, store_id, order_id, order_type, order_version, command_id, quote_json, status, created_at)
         VALUES (?, ?, ?, 'DINE_IN', 1, ?, '{}', 'ACTIVE', ?)`,
      ).bind(snapActiveOldId, storeId, ordOpenId, snapActiveOldId, twentyDaysAgo),
    ]);

    // TEST 15 & 16: Print jobs terminal vs PRINTING / CLAIMED
    const pjCompletedOldId = `pj-comp-old-${crypto.randomUUID()}`;
    const pjPrintingOldId = `pj-prnt-old-${crypto.randomUUID()}`;
    const pjClaimedOldId = `pj-clmd-old-${crypto.randomUUID()}`;

    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO print_jobs (id, store_id, idempotency_key, document_type, document_id, printer_role, status, attempt_count, created_at, completed_at)
         VALUES (?, ?, ?, 'order', ?, 'receipt', 'COMPLETED', 1, ?, ?)`,
      ).bind(
        pjCompletedOldId,
        storeId,
        `idemp-${pjCompletedOldId}`,
        ordPaidId,
        twentyDaysAgo,
        twentyDaysAgo,
      ),
      env.DB.prepare(
        `INSERT INTO print_jobs (id, store_id, idempotency_key, document_type, document_id, printer_role, status, attempt_count, created_at, printing_at)
         VALUES (?, ?, ?, 'order', ?, 'receipt', 'PRINTING', 1, ?, ?)`,
      ).bind(
        pjPrintingOldId,
        storeId,
        `idemp-${pjPrintingOldId}`,
        ordOpenId,
        twentyDaysAgo,
        twentyDaysAgo,
      ),
      env.DB.prepare(
        `INSERT INTO print_jobs (id, store_id, idempotency_key, document_type, document_id, printer_role, status, attempt_count, created_at, claimed_at)
         VALUES (?, ?, ?, 'order', ?, 'receipt', 'CLAIMED', 0, ?, ?)`,
      ).bind(
        pjClaimedOldId,
        storeId,
        `idemp-${pjClaimedOldId}`,
        ordOpenId,
        twentyDaysAgo,
        twentyDaysAgo,
      ),
    ]);

    // Permanent financial records (TEST 18)
    const invId = `inv-perm-${crypto.randomUUID()}`;
    const payId = `pay-perm-${crypto.randomUUID()}`;
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO invoices (id, store_id, order_id, display_code, subtotal, discount_total, total, status, issued_at, issued_by, snapshot_json)
         VALUES (?, ?, ?, 'H-PERM', 100000, 0, 100000, 'COMPLETED', ?, ?, '{}')`,
      ).bind(invId, storeId, ordPaidId, twentyDaysAgo, userId),
      env.DB.prepare(
        `INSERT INTO payments (id, store_id, order_id, method, status, amount, idempotency_key, created_by, created_at)
         VALUES (?, ?, ?, 'CASH', 'SUCCEEDED', 100000, ?, ?, ?)`,
      ).bind(payId, storeId, ordPaidId, `idemp-pay-${payId}`, userId, twentyDaysAgo),
    ]);

    // RUN 1 of Retention Cleanup (TEST 17 Part A)
    const service = new MaintenanceService(env);
    const result1 = await service.runRetentionCleanup();
    expect(result1.totalDeleted).toBeGreaterThanOrEqual(1);

    // Verify TEST 1: Old call batch + PAID parent => entries deleted, batch deleted
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batches WHERE id = ?')
        .bind(batch1PaidOld)
        .first(),
    ).toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batch_entries WHERE id = ?')
        .bind(entryIds.e1)
        .first(),
    ).toBeNull();

    // Verify TEST 2: Old call batch + CANCELLED parent => entries deleted, batch deleted
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batches WHERE id = ?')
        .bind(batch2CancelledOld)
        .first(),
    ).toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batch_entries WHERE id = ?')
        .bind(entryIds.e2)
        .first(),
    ).toBeNull();

    // Verify TEST 3: Old call batch + OPEN parent => PRESERVED
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batches WHERE id = ?')
        .bind(batch3OpenOld)
        .first(),
    ).not.toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batch_entries WHERE id = ?')
        .bind(entryIds.e3)
        .first(),
    ).not.toBeNull();

    // Verify TEST 4: Old call batch + PAYMENT_PENDING parent => PRESERVED
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batches WHERE id = ?')
        .bind(batch4PPOld)
        .first(),
    ).not.toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batch_entries WHERE id = ?')
        .bind(entryIds.e4)
        .first(),
    ).not.toBeNull();

    // Verify TEST 5: Fresh call batch + PAID parent => PRESERVED
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batches WHERE id = ?')
        .bind(batch5PaidFresh)
        .first(),
    ).not.toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batch_entries WHERE id = ?')
        .bind(entryIds.e5)
        .first(),
    ).not.toBeNull();

    // Verify TEST 6: Old orphan DINE_IN call batch => DELETED
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batches WHERE id = ?')
        .bind(batch6OrphanDineIn)
        .first(),
    ).toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batch_entries WHERE id = ?')
        .bind(entryIds.e6)
        .first(),
    ).toBeNull();

    // Verify TEST 7: Old orphan TAKEAWAY call batch => DELETED
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batches WHERE id = ?')
        .bind(batch7OrphanTakeaway)
        .first(),
    ).toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batch_entries WHERE id = ?')
        .bind(entryIds.e7)
        .first(),
    ).toBeNull();

    // Verify TEST 9 & 10: ORDER_BATCH_SAVED > 7 days deleted; fresh and security preserved
    expect(
      await env.DB.prepare('SELECT 1 FROM audit_logs WHERE id = ?')
        .bind(oldOrderBatchSavedAuditId)
        .first(),
    ).toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM audit_logs WHERE id = ?')
        .bind(freshOrderBatchSavedAuditId)
        .first(),
    ).not.toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM audit_logs WHERE id = ?')
        .bind(oldRevenueReportViewAuditId)
        .first(),
    ).toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM audit_logs WHERE id = ?').bind(securityAuditId).first(),
    ).not.toBeNull();

    // Verify TEST 11 & 12: Realtime published deleted; unpublished preserved
    expect(
      await env.DB.prepare('SELECT 1 FROM realtime_events WHERE event_id = ?')
        .bind(rtPublishedOldId)
        .first(),
    ).toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM realtime_events WHERE event_id = ?')
        .bind(rtUnpublishedOldId)
        .first(),
    ).not.toBeNull();

    // Verify TEST 13 & 14: Payment snapshot consumed deleted; active preserved
    expect(
      await env.DB.prepare('SELECT 1 FROM payment_snapshots WHERE id = ?')
        .bind(snapConsumedOldId)
        .first(),
    ).toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM payment_snapshots WHERE id = ?')
        .bind(snapActiveOldId)
        .first(),
    ).not.toBeNull();

    // Verify TEST 15 & 16: Terminal print job deleted; PRINTING and CLAIMED preserved
    expect(
      await env.DB.prepare('SELECT 1 FROM print_jobs WHERE id = ?').bind(pjCompletedOldId).first(),
    ).toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM print_jobs WHERE id = ?').bind(pjPrintingOldId).first(),
    ).not.toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM print_jobs WHERE id = ?').bind(pjClaimedOldId).first(),
    ).not.toBeNull();

    // Verify TEST 18: Permanent financial records preserved
    expect(
      await env.DB.prepare('SELECT 1 FROM orders WHERE id = ?').bind(ordPaidId).first(),
    ).not.toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM invoices WHERE id = ?').bind(invId).first(),
    ).not.toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM payments WHERE id = ?').bind(payId).first(),
    ).not.toBeNull();

    // RUN 2 of Retention Cleanup (TEST 17 Part B: Idempotency)
    const result2 = await service.runRetentionCleanup();
    expect(result2.totalDeleted).toBe(0);
    // After second run, active items and permanent records must still exist
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batches WHERE id = ?')
        .bind(batch3OpenOld)
        .first(),
    ).not.toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batches WHERE id = ?')
        .bind(batch4PPOld)
        .first(),
    ).not.toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batches WHERE id = ?')
        .bind(batch5PaidFresh)
        .first(),
    ).not.toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM orders WHERE id = ?').bind(ordPaidId).first(),
    ).not.toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM invoices WHERE id = ?').bind(invId).first(),
    ).not.toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM payments WHERE id = ?').bind(payId).first(),
    ).not.toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM print_jobs WHERE id = ?').bind(pjPrintingOldId).first(),
    ).not.toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM realtime_events WHERE event_id = ?')
        .bind(rtUnpublishedOldId)
        .first(),
    ).not.toBeNull();

    // TEST 8: Hard-delete invoice/order root-cause fix verification
    const ordToDelete = `ord-del-${crypto.randomUUID()}`;
    const batchToDelete = `batch-del-${crypto.randomUUID()}`;
    const entryToDelete = `entry-del-${crypto.randomUUID()}`;

    await env.DB.prepare(
      `INSERT INTO orders (id, store_id, table_id, display_code, status, version, opened_by, opened_at, created_at, updated_at)
       VALUES (?, ?, ?, 'ODEL', 'PAID', 1, ?, ?, ?, ?)`,
    )
      .bind(ordToDelete, storeId, tableIdDel, userId, now, now, now)
      .run();

    await env.DB.prepare(
      `INSERT INTO order_call_batches (id, store_id, order_id, order_type, sequence_no, actor_user_id, request_id, created_at)
       VALUES (?, ?, ?, 'DINE_IN', 1, ?, ?, ?)`,
    )
      .bind(batchToDelete, storeId, ordToDelete, userId, `req-${batchToDelete}`, now)
      .run();

    await env.DB.prepare(
      `INSERT INTO order_call_batch_entries (id, store_id, batch_id, order_id, change_type, product_id, product_type, product_name_snapshot, unit_price_snapshot, before_quantity_milli, delta_quantity_milli, after_quantity_milli, created_at)
       VALUES (?, ?, ?, ?, 'ADD', ?, 'QUANTITY', 'Prod', 10000, 0, 1000, 1000, ?)`,
    )
      .bind(entryToDelete, storeId, batchToDelete, ordToDelete, prodId, now)
      .run();

    // Hard-delete the order using OwnerInvoiceRepository
    const ownerInvoiceRepo = new OwnerInvoiceRepository(env.DB);
    const deleteResult = await ownerInvoiceRepo.deleteInvoice(
      storeId,
      ordToDelete,
      userId,
      'req-del-test',
    );
    expect(deleteResult.deleted).toBe(true);

    // Verify order is gone
    expect(
      await env.DB.prepare('SELECT 1 FROM orders WHERE id = ?').bind(ordToDelete).first(),
    ).toBeNull();
    // Verify NO orphan call batches or entries remain!
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batches WHERE id = ?')
        .bind(batchToDelete)
        .first(),
    ).toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batch_entries WHERE id = ?')
        .bind(entryToDelete)
        .first(),
    ).toBeNull();

    // Also verify takeaway hard-delete
    const taOrdToDelete = `ta-del-${crypto.randomUUID()}`;
    const taBatchToDelete = `ta-batch-del-${crypto.randomUUID()}`;
    const taEntryToDelete = `ta-entry-del-${crypto.randomUUID()}`;

    await env.DB.prepare(
      `INSERT INTO takeaway_orders (id, store_id, display_code, status, version, opened_by, opened_at, created_at, updated_at)
       VALUES (?, ?, 'TA-DEL', 'PAID', 1, ?, ?, ?, ?)`,
    )
      .bind(taOrdToDelete, storeId, userId, now, now, now)
      .run();

    await env.DB.prepare(
      `INSERT INTO order_call_batches (id, store_id, order_id, order_type, sequence_no, actor_user_id, request_id, created_at)
       VALUES (?, ?, ?, 'TAKEAWAY', 1, ?, ?, ?)`,
    )
      .bind(taBatchToDelete, storeId, taOrdToDelete, userId, `req-${taBatchToDelete}`, now)
      .run();

    await env.DB.prepare(
      `INSERT INTO order_call_batch_entries (id, store_id, batch_id, order_id, change_type, product_id, product_type, product_name_snapshot, unit_price_snapshot, before_quantity_milli, delta_quantity_milli, after_quantity_milli, created_at)
       VALUES (?, ?, ?, ?, 'ADD', ?, 'QUANTITY', 'Prod', 10000, 0, 1000, 1000, ?)`,
    )
      .bind(taEntryToDelete, storeId, taBatchToDelete, taOrdToDelete, prodId, now)
      .run();

    const taDeleteResult = await ownerInvoiceRepo.deleteInvoice(
      storeId,
      taOrdToDelete,
      userId,
      'req-del-ta-test',
    );
    expect(taDeleteResult.deleted).toBe(true);

    expect(
      await env.DB.prepare('SELECT 1 FROM takeaway_orders WHERE id = ?')
        .bind(taOrdToDelete)
        .first(),
    ).toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batches WHERE id = ?')
        .bind(taBatchToDelete)
        .first(),
    ).toBeNull();
    expect(
      await env.DB.prepare('SELECT 1 FROM order_call_batch_entries WHERE id = ?')
        .bind(taEntryToDelete)
        .first(),
    ).toBeNull();
  });
});
