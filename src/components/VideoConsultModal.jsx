import React, { useState, useEffect } from 'react';
import { ArrowLeft, CheckCircle2, CreditCard, Landmark, Loader2, Lock, ShieldCheck, Smartphone } from 'lucide-react';
import Modal from './ui/Modal';
import VideoCallRoom from './VideoCallRoom';
import { roomCodeFor } from '../lib/videoRoom';
import { SYMPTOMS_LIST, DOCTORS } from '../data/healthcareData';

export default function VideoConsultModal({ isOpen, onClose, preselectedDoctor = null }) {
  const [step, setStep] = useState('select'); // 'select' | 'payment' | 'matching' | 'connected'
  const [selectedConcern, setSelectedConcern] = useState(SYMPTOMS_LIST[0].name);
  const [paymentMethod, setPaymentMethod] = useState('upi'); // 'upi' | 'card' | 'netbanking'
  const [isPaying, setIsPaying] = useState(false);
  const [demoPaymentRef, setDemoPaymentRef] = useState('');

  const assignedDoctor = preselectedDoctor || DOCTORS[0];
  const roomCode = roomCodeFor(assignedDoctor.name);
  const patientName = (() => {
    try {
      const saved = JSON.parse(localStorage.getItem('nayacura_user') || 'null');
      return saved?.name || 'Patient';
    } catch {
      return 'Patient';
    }
  })();

  useEffect(() => {
    let timer;
    if (step === 'matching') {
      timer = setTimeout(() => {
        setStep('connected');
      }, 2500);
    }
    return () => clearTimeout(timer);
  }, [step]);

  const handleEndCall = () => {
    setStep('select');
    setIsPaying(false);
    setDemoPaymentRef('');
    onClose();
  };

  const handleDemoPay = () => {
    if (isPaying) return;
    setIsPaying(true);
    const ref = `DEMO-PAY-${Math.floor(100000 + Math.random() * 900000)}`;
    setTimeout(() => {
      setDemoPaymentRef(ref);
      setIsPaying(false);
      recordConsultRequest();
      setStep('matching');
    }, 1200);
  };

  /** Lets the admin console see that a consult was requested (best effort). */
  const recordConsultRequest = () => {
    void (async () => {
      try {
        let patientName = 'Guest patient';
        let phone = '';
        try {
          const saved = JSON.parse(localStorage.getItem('nayacura_user') || 'null');
          if (saved?.name) patientName = saved.name;
          if (saved?.phone) phone = String(saved.phone);
        } catch {
          /* ignore malformed local storage */
        }
        if (!phone) return; // no contact number: nothing actionable for the care team
        let token = document.cookie
          .split('; ')
          .find((row) => row.startsWith('nayacura_csrf='))
          ?.split('=')[1];
        if (!token) {
          await fetch('/api/auth/csrf', { credentials: 'include' }).catch(() => null);
          token = document.cookie
            .split('; ')
            .find((row) => row.startsWith('nayacura_csrf='))
            ?.split('=')[1];
        }
        await fetch('/api/consult-requests', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { 'X-CSRF-Token': decodeURIComponent(token) } : {}),
          },
          body: JSON.stringify({
            fullName: patientName,
            phone,
            doctorName: assignedDoctor?.name,
            mode: 'VIDEO',
            preferredTime: 'Instant',
          }),
        });
      } catch {
        /* best effort only */
      }
    })();
  };

  // Once connected the real consultation room takes over the whole screen so the
  // clinician joins the same room (and the modal does not double-wrap it).
  if (step === 'connected') {
    return (
      <VideoCallRoom
        roomCode={roomCode}
        role="patient"
        selfName={patientName}
        peerName={assignedDoctor.name}
        appointment={{ timeSlot: 'Instant online consultation' }}
        onClose={handleEndCall}
      />
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleEndCall}
      title="Discreet Online Consultation"
      subtitle="Private online consultation — talk via Video or Audio anytime inside the call"
      maxWidth="max-w-xl"
    >
      {step === 'select' && (
        <div className="space-y-5">
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-brand-green text-white flex items-center justify-center flex-shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-brand-green-dark">100% Anonymous &amp; Online Only</h4>
              <p className="text-xs text-emerald-700">Switch between Audio (camera off) and Video freely inside your private call room</p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              Select your intimate health concern
            </label>
            <div className="grid grid-cols-2 gap-2">
              {SYMPTOMS_LIST.map((sym) => (
                <button
                  key={sym.id}
                  type="button"
                  onClick={() => setSelectedConcern(sym.name)}
                  className={`p-3 text-left rounded-xl border text-xs font-bold transition ${
                    selectedConcern === sym.name
                      ? 'border-brand-green bg-emerald-50 text-brand-green-dark ring-2 ring-brand-green/20'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="block truncate">{sym.name}</span>
                  <span className="text-[10px] text-slate-400 font-normal">{sym.specialty}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2 text-xs text-slate-600">
            <div className="flex justify-between gap-3 font-bold text-slate-800">
              <span>Consultation Fee:</span>
              <span>₹{assignedDoctor.videoFee}</span>
            </div>
            <div className="flex justify-between gap-3 text-slate-500">
              <span className="shrink-0">Includes:</span>
              <span className="text-right">15-20 Min Private Audio or Video Session + Official Digital Prescription + Free 7-Day Follow-up</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setStep('payment')}
            className="w-full py-3.5 rounded-2xl bg-brand-green hover:bg-brand-green-dark text-white font-bold text-sm shadow-md transition flex items-center justify-center gap-2"
          >
            <Lock className="w-4 h-4" />
            <span>Continue to Payment (₹{assignedDoctor.videoFee})</span>
          </button>
        </div>
      )}

      {step === 'payment' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
            <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
            <div>
              <p className="font-bold">DEMO PAYMENT MODE</p>
              <p className="text-[11px] text-amber-800 mt-0.5">
                No real money will be charged. No card number or UPI PIN is required for this demo checkout.
              </p>
            </div>
          </div>

          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2 text-xs">
            <div className="flex justify-between gap-3 text-slate-600">
              <span>Specialist</span>
              <span className="font-bold text-slate-800 text-right">{assignedDoctor.name}</span>
            </div>
            <div className="flex justify-between gap-3 text-slate-600">
              <span>Concern</span>
              <span className="font-semibold text-slate-800 text-right">{selectedConcern}</span>
            </div>
            <div className="flex justify-between gap-3 border-t border-slate-200 pt-2 text-sm font-extrabold text-[#0B3B82]">
              <span>Total Payable (Demo)</span>
              <span>₹{assignedDoctor.videoFee}</span>
            </div>
          </div>

          <div>
            <p className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              Select Demo Payment Method
            </p>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'upi', label: 'UPI', icon: Smartphone },
                { id: 'card', label: 'Card', icon: CreditCard },
                { id: 'netbanking', label: 'Net Banking', icon: Landmark },
              ].map((method) => {
                const Icon = method.icon;
                const active = paymentMethod === method.id;
                return (
                  <button
                    key={method.id}
                    type="button"
                    onClick={() => setPaymentMethod(method.id)}
                    aria-pressed={active}
                    className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-3 text-xs font-bold transition ${
                      active
                        ? 'border-brand-green bg-emerald-50 text-brand-green-dark ring-2 ring-brand-green/20'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{method.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={isPaying}
              onClick={() => setStep('select')}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 px-4 py-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition disabled:opacity-50"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
            <button
              type="button"
              disabled={isPaying}
              onClick={handleDemoPay}
              className="flex-1 py-3.5 rounded-2xl bg-brand-green hover:bg-brand-green-dark text-white font-bold text-sm shadow-md transition flex items-center justify-center gap-2 disabled:opacity-70"
            >
              {isPaying ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Processing Demo Payment...</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  <span>Pay ₹{assignedDoctor.videoFee} (Demo)</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {step === 'matching' && (
        <div className="text-center py-12 space-y-6">
          <div className="relative w-24 h-24 mx-auto flex items-center justify-center">
            <div className="absolute inset-0 rounded-full border-4 border-emerald-500/20 animate-ping" />
            <div className="absolute inset-2 rounded-full border-4 border-emerald-500/40 animate-pulse" />
            <div className="w-16 h-16 rounded-full bg-brand-green text-white flex items-center justify-center shadow-lg">
              <Lock className="w-8 h-8" />
            </div>
          </div>

          <div>
            <h3 className="text-xl font-bold text-brand-navy">Establishing Encrypted Connection...</h3>
            <p className="text-xs text-slate-500 mt-1">Connecting securely with {assignedDoctor.name} ({assignedDoctor.specialty})</p>
            {demoPaymentRef && (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-[#15803D]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Demo Payment Verified ({demoPaymentRef})
              </p>
            )}
          </div>

          <div className="max-w-xs mx-auto bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs text-slate-600 flex items-center justify-center gap-2">
            <ShieldCheck className="w-4 h-4 text-brand-green" />
            <span>256-Bit Encrypted & Zero Recording</span>
          </div>
        </div>
      )}
    </Modal>
  );
}
