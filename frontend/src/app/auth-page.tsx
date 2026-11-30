'use client';

import React, { useState } from 'react';
import { useAuth, UserRole } from './auth-context';
import './auth.css';

type Mode = 'login' | 'register';

const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'ผู้ดูแลระบบ',
  MANAGER: 'ผู้จัดการ',
  INSPECTOR: 'เจ้าหน้าที่ตรวจสอบ',
};

function BrandMark() {
  return (
    <div className="ps-brand-mark" aria-hidden="true">
      <svg viewBox="0 0 48 48" fill="none">
        <rect width="48" height="48" rx="16" fill="currentColor" />
        <path d="M12 27c1-10 10-16 23-16-1 13-7 22-17 23-4 0-7-3-6-7Z" fill="#fff" />
        <path d="M12 38c5-10 11-15 20-21" stroke="#166534" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="34" cy="32" r="5" fill="#D9F99D" stroke="#166534" strokeWidth="1.5" />
      </svg>
    </div>
  );
}

function Icon({ type }: { type: 'mail' | 'lock' | 'user' | 'eye' | 'shield' }) {
  const paths: Record<string, React.ReactNode> = {
    mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></>,
    lock: <><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
    user: <><circle cx="12" cy="8" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></>,
    eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
    shield: <><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /><path d="m9 12 2 2 4-4" /></>,
  };
  return (
    <svg
      className="ps-input-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[type]}
    </svg>
  );
}

export default function AuthPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState<UserRole>('INSPECTOR');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const switchMode = (nextMode: Mode) => {
    setMode(nextMode);
    setError('');
    setEmail('');
    setName('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');

    if (mode === 'register') {
      if (!name.trim()) return setError('กรุณากรอกชื่อ-นามสกุล');
      if (password.length < 6) return setError('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');
      if (password !== confirmPassword) return setError('รหัสผ่านไม่ตรงกัน');
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
      } else {
        await register(email.trim(), name.trim(), password, role);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="ps-auth-page">

      {/* ── Left showcase ── */}
      <section className="ps-showcase" aria-label="PestScan AI">
        <div className="ps-showcase-glow ps-glow-one" />
        <div className="ps-showcase-glow ps-glow-two" />

        <div className="ps-showcase-content">
          {/* Brand */}
          <div className="ps-brand">
            <BrandMark />
            <span>PestScan <b>AI</b></span>
          </div>

          {/* Hero */}
          <div className="ps-hero-copy">
            <div className="ps-eyebrow">
              <span className="ps-live-dot" />
              ระบบตรวจสอบอัตโนมัติ
            </div>
            <h1>
              รู้ทันแมลงศัตรูพืช<br />
              <span>ปกป้องทุกพื้นที่</span>
            </h1>
            <p className="ps-hero-description">
              วิเคราะห์ภาพแผ่นกาวดักแมลงด้วย AI แม่นยำสูง
              ติดตามสถานการณ์ทุกโซนแบบเรียลไทม์ และจัดทำรายงานตามมาตรฐาน HACCP โดยอัตโนมัติ
            </p>
          </div>

          {/* Scan preview card */}
          <div className="ps-scan-card">
            <div className="ps-scan-image">
              <div className="ps-leaf leaf-a" />
              <div className="ps-leaf leaf-b" />
              <div className="ps-leaf leaf-c" />
              <div className="ps-scan-grid" />
              <div className="ps-detection-box">
                <span>พบแมลง · ความแม่นยำ 98.4%</span>
              </div>
              <div className="ps-scan-label">
                <span className="ps-live-dot" />
                ตัวอย่างการวิเคราะห์
              </div>
            </div>
            <div className="ps-scan-footer">
              <div>
                <span className="ps-mini-icon">✳</span>
                <div>
                  <b>วิเคราะห์ภาพอัตโนมัติ</b>
                  <small>ตรวจจับแมลงและระบุตำแหน่งได้ทันที</small>
                </div>
              </div>
              <span className="ps-scan-status">พร้อมใช้งาน</span>
            </div>
          </div>

          {/* Feature grid */}
          <div className="ps-feature-grid">
            <div className="ps-feature">
              <span className="ps-feature-symbol">⌁</span>
              <div>
                <b>วิเคราะห์ด้วย AI</b>
                <small>ตรวจจับแมลงแม่นยำสูง</small>
              </div>
            </div>
            <div className="ps-feature">
              <span className="ps-feature-symbol">▥</span>
              <div>
                <b>แดชบอร์ดเรียลไทม์</b>
                <small>ติดตามสถานะทุกโซน</small>
              </div>
            </div>
            <div className="ps-feature">
              <span className="ps-feature-symbol">◈</span>
              <div>
                <b>รายงาน HACCP</b>
                <small>จัดทำรายงานอัตโนมัติ</small>
              </div>
            </div>
            <div className="ps-feature">
              <span className="ps-feature-symbol">⌖</span>
              <div>
                <b>ผังจุดตรวจสอบ</b>
                <small>ครอบคลุมทุกพื้นที่โรงงาน</small>
              </div>
            </div>
          </div>

          <p className="ps-panel-footnote">ความแม่นยำ · ความปลอดภัย · ประสิทธิภาพ</p>
        </div>
      </section>

      {/* ── Right form ── */}
      <section className="ps-form-side">
        {/* Mobile brand (shown only on small screen) */}
        <div className="ps-mobile-brand">
          <BrandMark />
          <span>PestScan <b>AI</b></span>
        </div>

        <div className="ps-auth-card">
          {/* Top line */}
          <div className="ps-form-topline">
            <span className="ps-form-kicker">ระบบตรวจสอบโรงงาน</span>
            <span className="ps-secure">
              <Icon type="shield" />
              ปลอดภัย
            </span>
          </div>

          {/* Tabs */}
          <div className="ps-tabs" role="tablist" aria-label="เลือกประเภทบัญชี">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={mode === 'login' ? 'active' : ''}
              onClick={() => switchMode('login')}
            >
              เข้าสู่ระบบ
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={mode === 'register' ? 'active' : ''}
              onClick={() => switchMode('register')}
            >
              สมัครสมาชิก
            </button>
          </div>

          {/* Heading */}
          <header className="ps-form-heading">
            <h2>{mode === 'login' ? 'ยินดีต้อนรับกลับมา' : 'สร้างบัญชีใหม่'}</h2>
            <p>
              {mode === 'login'
                ? 'เข้าสู่ระบบเพื่อเริ่มใช้งาน'
                : 'กรอกข้อมูลเพื่อเริ่มใช้งาน PestScan AI'}
            </p>
          </header>

          {/* Form */}
          <form className="ps-form" onSubmit={handleSubmit}>
            {mode === 'register' && (
              <div className="ps-field">
                <label htmlFor="ps-name">ชื่อ-นามสกุล</label>
                <div className="ps-input-wrap">
                  <Icon type="user" />
                  <input
                    id="ps-name"
                    type="text"
                    placeholder="กรอกชื่อ-นามสกุล"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    required
                    autoComplete="name"
                  />
                </div>
              </div>
            )}

            <div className="ps-field">
              <label htmlFor="ps-email">อีเมล</label>
              <div className="ps-input-wrap">
                <Icon type="mail" />
                <input
                  id="ps-email"
                  type="email"
                  placeholder="name@company.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                />
              </div>
            </div>

            <div className="ps-field">
              <div className="ps-label-row">
                <label htmlFor="ps-password">รหัสผ่าน</label>
                {mode === 'register' && (
                  <span className="ps-label-hint">อย่างน้อย 6 ตัวอักษร</span>
                )}
              </div>
              <div className="ps-input-wrap">
                <Icon type="lock" />
                <input
                  id="ps-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="กรอกรหัสผ่าน"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  minLength={6}
                />
                <button
                  type="button"
                  className="ps-password-toggle"
                  onClick={() => setShowPassword(v => !v)}
                  aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                >
                  <Icon type="eye" />
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <>
                <div className="ps-field">
                  <label htmlFor="ps-confirm-password">ยืนยันรหัสผ่าน</label>
                  <div className="ps-input-wrap">
                    <Icon type="lock" />
                    <input
                      id="ps-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="กรอกรหัสผ่านอีกครั้ง"
                      value={confirmPassword}
                      onChange={e => setConfirmPassword(e.target.value)}
                      required
                      autoComplete="new-password"
                      minLength={6}
                    />
                  </div>
                </div>

                <div className="ps-field">
                  <label htmlFor="ps-role">ตำแหน่งในองค์กร</label>
                  <div className="ps-input-wrap">
                    <Icon type="shield" />
                    <select
                      id="ps-role"
                      value={role}
                      onChange={e => setRole(e.target.value as UserRole)}
                    >
                      {(Object.keys(ROLE_LABELS) as UserRole[])
                        .filter(r => r !== 'ADMIN')
                        .map(r => (
                          <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                        ))}
                    </select>
                  </div>
                </div>
              </>
            )}

            {error && (
              <div className="ps-error" role="alert">
                <span>!</span>
                {error}
              </div>
            )}

            <button className="ps-submit" type="submit" disabled={loading}>
              {loading
                ? <><span className="ps-spinner" /> กำลังดำเนินการ...</>
                : <>{mode === 'login' ? 'เข้าสู่ระบบ' : 'สร้างบัญชีใหม่'} <span aria-hidden="true">→</span></>
              }
            </button>
          </form>

          {/* Switch mode */}
          <div className="ps-form-bottom">
            <span className="ps-bottom-line" />
            <p>
              {mode === 'login' ? 'ยังไม่มีบัญชีใช่ไหม?' : 'มีบัญชีอยู่แล้ว?'}
              <button type="button" onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}>
                {mode === 'login' ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ'}
              </button>
            </p>
          </div>

          <p className="ps-privacy">
            การเข้าใช้งานแสดงว่าคุณยอมรับข้อกำหนดการใช้งานและนโยบายความเป็นส่วนตัว
          </p>
        </div>

        <footer className="ps-footer">
          <span>© {new Date().getFullYear()} PestScan AI</span>
          <span><i /> ระบบพร้อมใช้งาน</span>
        </footer>
      </section>
    </main>
  );
}
