import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ApiClientError,
  apiClient,
  mapBookingRow,
  mapMediaRow,
  mapPropertyRow,
} from './apiClient';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  apiClient.setCsrfToken('');
});

describe('API Client & Row Mappers', () => {
  it('maps MySQL snake_case rows accurately for properties, bookings, and media', () => {
    const prop = mapPropertyRow({
      id: '3',
      code: 'RM-804',
      slug: 'room-804',
      name: 'Room 804',
      category: 'single_room',
      floor_label: 'Ground Floor',
      gender_policy: 'any',
      booking_mode: 'approval_required',
      pricing_model: 'per_unit',
      supported_durations_json: '["daily","weekly","monthly"]',
      min_daily_rate_pkr: 4000,
      max_daily_rate_pkr: 5000,
      default_weekly_rate_pkr: 24000,
      min_monthly_rate_pkr: 55000,
      security_deposit_pkr: 15000,
      min_occupants: 1,
      max_occupants: 2,
      current_occupancy: 0,
      attached_bath: 1,
      furnished: 1,
      amenities_json: '["Wi-Fi","Attached Bath"]',
      summary: 'Quiet room',
      description: 'Executive single room.',
      hero_image: '/assets/images/room-804-private.jpg',
      is_active: 1,
    });
    assert.equal(prop.id, 3);
    assert.deepEqual(prop.supportedDurations, ['daily', 'weekly', 'monthly']);
    assert.equal(prop.minDailyRatePkr, 4000);
    assert.equal(prop.attachedBath, true);

    const bkg = mapBookingRow({
      id: 9,
      booking_code: 'PER-BKG-2026-00009',
      invoice_number: 'PER-INV-2026-00004',
      customer_id: 4,
      customer_code: 'PER-CUS-2026-00004',
      customer_name: 'Tariq Mahmood',
      customer_phone: '03001234567',
      property_id: 1,
      property_name: 'Apartment 1',
      property_slug: 'apartment-1',
      duration_type: 'monthly',
      check_in_date: '2026-12-01',
      check_out_date: '2026-12-31',
      occupants: 2,
      status: 'confirmed',
      payment_status: 'verified',
      unit_rate_pkr: 95000,
      base_rent_pkr: 95000,
      discount_pkr: 0,
      net_rent_pkr: 95000,
      security_deposit_pkr: 25000,
      total_payable_pkr: 120000,
      advance_paid_pkr: 120000,
      outstanding_balance_pkr: 0,
      receipt_file_path: 'abc123receipt',
    });
    assert.equal(bkg.bookingCode, 'PER-BKG-2026-00009');
    assert.equal(bkg.invoiceNumber, 'PER-INV-2026-00004');
    assert.equal(bkg.pricing.totalPayablePkr, 120000);
    assert.equal(bkg.receiptFileUrl, '/api/v1/portal/files/abc123receipt');

    const media = mapMediaRow({
      id: 7,
      title: 'Suite Photo',
      media_url: '/api/v1/public/files/abc',
      media_type: 'image',
      alt_text: 'Suite living room',
      is_cover: 1,
      is_public: 1,
      sort_order: 2,
    });
    assert.equal(media.id, '7');
    assert.equal(media.isCover, true);
    assert.equal(media.url, '/api/v1/public/files/abc');
  });

  it('attaches X-CSRF-Token on state-changing requests and throws structured ApiClientError on HTML/404 responses', async () => {
    apiClient.setCsrfToken('csrf-test-token-123');

    let capturedHeaders: Record<string, string> = {};
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      capturedHeaders = (init?.headers as Record<string, string>) ?? {};
      return new Response(
        JSON.stringify({ ok: true, data: { inquiryCode: 'PER-INQ-2026-00001' } }),
        { status: 201, headers: { 'content-type': 'application/json' } }
      );
    }) as typeof fetch;

    const created = await apiClient.submitContactInquiry({
      fullName: 'Bilal Ahmed',
      phone: '03001234567',
      subject: 'Corporate Stay',
      message: 'Need availability for January stay.',
    });
    assert.equal(created.inquiryCode, 'PER-INQ-2026-00001');
    assert.equal(capturedHeaders['X-CSRF-Token'], 'csrf-test-token-123');

    // Simulate static server returning index.html HTML with 404 or 200 instead of JSON API
    for (const status of [404, 200]) {
      globalThis.fetch = (async () =>
        new Response('<!doctype html><html></html>', {
          status,
          headers: { 'content-type': 'text/html' },
        })) as typeof fetch;

      await assert.rejects(
        () => apiClient.getPublicProperties(),
        (err: unknown) =>
          err instanceof ApiClientError &&
          err.code === 'INVALID_BACKEND_RESPONSE' &&
          err.isNetworkError === true
      );
    }
  });

  it('rejects with ApiClientError(isNetworkError=true) when fetch throws network failure', async () => {
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;

    await assert.rejects(
      () => apiClient.checkPortalEntry('/per-management-access'),
      (err: unknown) =>
        err instanceof ApiClientError &&
        err.code === 'NETWORK_UNAVAILABLE' &&
        err.isNetworkError === true
    );
  });
});
