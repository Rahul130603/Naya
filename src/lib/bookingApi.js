/**
 * Authoritative booking API client shared by the Home scheduler and Doctor booking modal.
 * - Never fabricates fallback slots or booking IDs.
 * - Never writes browser-local confirmed bookings.
 * - Always attaches credentials and CSRF tokens for mutations.
 */

function readCookie(name) {
  if (typeof document === 'undefined') return '';
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.split('=').slice(1).join('=')) : '';
}

export async function ensureCsrfToken() {
  let token = readCookie('nayacura_csrf');
  if (!token) {
    await fetch('/api/auth/csrf', { credentials: 'include' }).catch(() => null);
    token = readCookie('nayacura_csrf');
  }
  return token;
}

async function parseJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

export function makeIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export function formatPaiseToRupees(paise) {
  const num = Number(paise);
  if (!Number.isFinite(num)) return '0';
  return Math.round(num / 100).toLocaleString('en-IN');
}

export async function fetchCurrentUser() {
  try {
    const response = await fetch('/api/auth/me', {
      credentials: 'include',
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const data = await parseJson(response);
    return data?.user || null;
  } catch {
    return null;
  }
}

export async function fetchBookableDoctors({ mode, specialty, search } = {}) {
  const params = new URLSearchParams({ bookable: 'true', limit: '50' });
  if (mode === 'ONLINE' || mode === 'IN_PERSON') params.set('mode', mode);
  if (specialty) params.set('specialization', specialty);
  if (search) params.set('search', search);

  try {
    const response = await fetch(`/api/doctors?${params.toString()}`, {
      credentials: 'include',
      cache: 'no-store',
    });
    const data = await parseJson(response);
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        doctors: [],
        message: data?.message || 'Could not load verified clinicians from the server.',
      };
    }
    const doctors = Array.isArray(data?.doctors)
      ? data.doctors.filter((d) => d && d.verified && d.isDemo === false && d.id && d.slug)
      : [];
    return { ok: true, status: response.status, doctors };
  } catch {
    return {
      ok: false,
      status: 0,
      doctors: [],
      message: 'Booking service is unreachable. No fallback doctors or slots were loaded.',
    };
  }
}

export async function fetchDoctorAvailability(doctorRef, mode = 'ONLINE', days = 21) {
  const ref = String(doctorRef || '').trim();
  if (!ref) {
    return {
      ok: false,
      status: 400,
      bookable: false,
      days: [],
      doctor: null,
      timezone: 'Asia/Kolkata',
      message: 'No verified clinician identifier was provided.',
    };
  }

  const params = new URLSearchParams({
    mode: mode === 'IN_PERSON' ? 'IN_PERSON' : 'ONLINE',
    days: String(days),
  });
  try {
    const response = await fetch(
      `/api/doctors/${encodeURIComponent(ref)}/availability?${params.toString()}`,
      { credentials: 'include', cache: 'no-store' },
    );
    const data = await parseJson(response);
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        bookable: false,
        days: [],
        doctor: null,
        timezone: 'Asia/Kolkata',
        message: data?.message || 'Could not load live availability for this clinician.',
      };
    }
    return {
      ok: true,
      status: response.status,
      bookable: data?.bookable !== false,
      reason: data?.reason || '',
      days: Array.isArray(data?.days) ? data.days : [],
      timezone: data?.timezone || 'Asia/Kolkata',
      mode: data?.mode || mode,
      doctor: data?.doctor || null,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      bookable: false,
      days: [],
      doctor: null,
      timezone: 'Asia/Kolkata',
      message: 'Availability service is unreachable. Please retry in a moment.',
    };
  }
}

export async function createAppointment(payload, { idempotencyKey } = {}) {
  try {
    const csrfToken = await ensureCsrfToken();
    const response = await fetch('/api/appointments', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: JSON.stringify({
        ...payload,
        ...(idempotencyKey ? { idempotencyKey } : {}),
      }),
    });
    const data = await parseJson(response);
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        code: data?.code || '',
        details: data?.details || null,
        message: data?.message || 'Could not hold this appointment slot.',
      };
    }
    return {
      ok: true,
      status: response.status,
      appointment: data?.appointment || null,
      payment: data?.payment || null,
      replayed: Boolean(data?.replayed),
      message: data?.message || '',
    };
  } catch {
    return {
      ok: false,
      status: 0,
      code: 'NETWORK_OFFLINE',
      message: 'Network error while contacting the booking server. No booking was created.',
    };
  }
}

export function formatSlotDate(iso, timezone = 'Asia/Kolkata') {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: timezone || 'Asia/Kolkata',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function formatSlotTime(iso, timezone = 'Asia/Kolkata') {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: timezone || 'Asia/Kolkata',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function normalizeServerAppointment(item) {
  if (!item || !item.id) return null;
  const tz = item.timezone || 'Asia/Kolkata';
  const startIso = item.startAt || item.date || '';
  const doctorName = item.doctorName || item.doctor?.name || 'Verified Specialist';
  const doctorSpecialty =
    item.doctorSpecialty ||
    item.doctor?.specializations?.[0]?.name ||
    item.doctor?.title ||
    'Specialist';
  const totalPaise =
    typeof item.payment?.totalPaise === 'number'
      ? item.payment.totalPaise
      : typeof item.doctor?.feePaise === 'number'
        ? item.doctor.feePaise
        : 0;
  const feeRupees =
    typeof item.fee === 'number' ? item.fee : totalPaise > 0 ? Math.round(totalPaise / 100) : 0;

  return {
    ...item,
    id: item.id,
    bookingId: item.bookingId || item.reference || item.id,
    reference: item.bookingId || item.reference || item.id,
    doctorId: item.doctorId || item.doctor?.id || '',
    doctorSlug: item.doctorSlug || item.doctor?.slug || '',
    doctorName,
    doctorSpecialty,
    doctorPhoto: item.doctorPhoto || item.doctor?.photoUrl || '',
    startAt: startIso,
    endAt: item.endAt || '',
    date: startIso,
    timezone: tz,
    day: item.day || formatSlotDate(startIso, tz),
    timeSlot: item.timeSlot || formatSlotTime(startIso, tz),
    mode: item.mode || 'ONLINE',
    status: item.status || 'PENDING_PAYMENT',
    paymentStatus: item.paymentStatus || item.payment?.status || 'CREATED',
    fee: feeRupees,
    isServer: true,
  };
}

export async function fetchPatientAppointments(filter = 'all') {
  try {
    const params = new URLSearchParams({ filter });
    const response = await fetch(`/api/patient/appointments?${params.toString()}`, {
      credentials: 'include',
      cache: 'no-store',
    });
    const data = await parseJson(response);
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        appointments: [],
        message:
          response.status === 401 || response.status === 403
            ? 'Your patient session could not be verified. Please sign in again.'
            : data?.message || 'Could not load your appointments from the server.',
      };
    }
    const raw = Array.isArray(data?.appointments) ? data.appointments : [];
    const appointments = raw.map(normalizeServerAppointment).filter(Boolean);
    return { ok: true, status: response.status, appointments };
  } catch {
    return {
      ok: false,
      status: 0,
      appointments: [],
      message: 'Appointment service is unreachable. Please retry.',
    };
  }
}

export async function verifyAppointmentPayment(appointmentId, payload) {
  try {
    const csrfToken = await ensureCsrfToken();
    const response = await fetch(
      `/api/appointments/${encodeURIComponent(appointmentId)}/payment/verify`,
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
        },
        body: JSON.stringify(payload),
      },
    );
    const data = await parseJson(response);
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        code: data?.code || '',
        message: data?.message || 'Payment verification failed. Appointment was not confirmed.',
      };
    }
    return {
      ok: true,
      status: response.status,
      appointment: data?.appointment || null,
      payment: data?.payment || null,
      message: data?.message || '',
    };
  } catch {
    return {
      ok: false,
      status: 0,
      code: 'NETWORK_OFFLINE',
      message: 'Network error while verifying payment. Please check your dashboard before retrying.',
    };
  }
}
