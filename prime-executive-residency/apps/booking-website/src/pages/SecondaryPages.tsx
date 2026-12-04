import React, { useState } from 'react';
import { CheckCircle2, Mail, MapPin, Phone } from 'lucide-react';
import type { CmsSiteConfig } from '../../../../shared/types';

export const GalleryPage: React.FC<{ cmsConfig: CmsSiteConfig }> = ({ cmsConfig }) => {
  const publicMedia = [...cmsConfig.mediaLibrary]
    .filter((item) => item.isPublic)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <div className="mx-auto max-w-7xl px-6 py-12 space-y-8">
      <div className="space-y-2 border-b border-black/10 pb-6">
        <p className="text-xs font-medium" style={{ color: 'var(--per-accent)' }}>
          Visual Tour
        </p>
        <h1
          className="text-4xl font-semibold"
          style={{ fontFamily: 'var(--per-font-display)', color: 'var(--per-primary)' }}
        >
          Residency Gallery
        </h1>
      </div>

      {publicMedia.length === 0 ? (
        <div className="rounded-xl border border-black/10 bg-white p-10 text-center text-sm text-[#525866]">
          No gallery media is currently published.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {publicMedia.map((photo) => (
            <figure
              key={photo.id}
              style={{ borderRadius: 'var(--per-radius)', backgroundColor: 'var(--per-surface)' }}
              className="overflow-hidden border border-black/10"
            >
              {photo.mediaType === 'video' ? (
                <video
                  src={photo.url}
                  controls
                  aria-label={photo.altText || photo.title}
                  className="aspect-[16/10] w-full object-cover"
                />
              ) : (
                <img
                  src={photo.url}
                  alt={photo.altText || photo.title}
                  className="aspect-[16/10] w-full object-cover"
                  referrerPolicy="no-referrer"
                />
              )}
              <figcaption className="px-5 py-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium" style={{ color: 'var(--per-primary)' }}>
                    {photo.title}
                  </span>
                  {photo.isCover && (
                    <span className="text-[11px] font-semibold" style={{ color: 'var(--per-accent)' }}>
                      Featured Cover
                    </span>
                  )}
                </div>
                {photo.description && (
                  <p className="text-xs" style={{ color: 'var(--per-muted)' }}>
                    {photo.description}
                  </p>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
};

export const ContactPage: React.FC<{ cmsConfig: CmsSiteConfig }> = ({ cmsConfig }) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim() || !message.trim()) return;
    setSubmitted(true);
  };

  return (
    <div className="mx-auto max-w-5xl px-6 py-12">
      <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
        <div className="space-y-4 md:col-span-5">
          <p className="text-xs font-medium" style={{ color: 'var(--per-accent)' }}>
            Reservations Desk
          </p>
          <h1
            className="text-4xl font-semibold"
            style={{ fontFamily: 'var(--per-font-display)', color: 'var(--per-primary)' }}
          >
            Contact Prime Executive Residency
          </h1>
          <div className="space-y-3 pt-2 text-sm tabular-nums" style={{ color: 'var(--per-muted)' }}>
            <p className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--per-accent)' }} />
              <span>
                <strong style={{ color: 'var(--per-primary)' }}>Address:</strong>{' '}
                {cmsConfig.addressLine}, {cmsConfig.cityCountry}
              </span>
            </p>
            <p className="flex items-center gap-2.5">
              <Phone className="h-4 w-4 shrink-0" style={{ color: 'var(--per-accent)' }} />
              <span>
                <strong style={{ color: 'var(--per-primary)' }}>Phone:</strong>{' '}
                <a
                  href={`tel:${cmsConfig.contactPhone}`}
                  className="font-medium underline"
                  style={{ color: 'var(--per-primary)' }}
                >
                  {cmsConfig.contactPhone}
                </a>
              </span>
            </p>
            <p className="flex items-center gap-2.5">
              <Mail className="h-4 w-4 shrink-0" style={{ color: 'var(--per-accent)' }} />
              <span>
                <strong style={{ color: 'var(--per-primary)' }}>Email:</strong>{' '}
                <a
                  href={`mailto:${cmsConfig.contactEmail}`}
                  className="font-medium underline"
                  style={{ color: 'var(--per-primary)' }}
                >
                  {cmsConfig.contactEmail}
                </a>
              </span>
            </p>
          </div>
        </div>

        <div
          style={{ borderRadius: 'var(--per-radius)', backgroundColor: 'var(--per-surface)' }}
          className="border border-black/10 p-6 md:col-span-7"
        >
          {submitted ? (
            <div className="flex items-start gap-3 py-6 text-sm text-emerald-800">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              <div>
                <p className="font-semibold">Inquiry Recorded</p>
                <p className="mt-1 text-[#525866]">
                  Thank you, {name}. Our reservations desk will respond at {phone}.
                </p>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="contact-name" className="block text-xs font-medium text-[#525866] mb-1">
                  Your Name
                </label>
                <input
                  id="contact-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-[#D4C5A3] bg-white px-3 py-2 text-sm text-[#14171F]"
                />
              </div>
              <div>
                <label htmlFor="contact-phone" className="block text-xs font-medium text-[#525866] mb-1">
                  Phone or Email
                </label>
                <input
                  id="contact-phone"
                  type="text"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-lg border border-[#D4C5A3] bg-white px-3 py-2 text-sm text-[#14171F]"
                />
              </div>
              <div>
                <label htmlFor="contact-msg" className="block text-xs font-medium text-[#525866] mb-1">
                  Message
                </label>
                <textarea
                  id="contact-msg"
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full rounded-lg border border-[#D4C5A3] bg-white px-3 py-2 text-sm text-[#14171F]"
                />
              </div>
              <button
                type="submit"
                style={{
                  backgroundColor: 'var(--per-btn-bg)',
                  color: 'var(--per-btn-text)',
                  borderRadius: 'var(--per-radius)',
                }}
                className="px-5 py-2.5 text-sm font-medium hover:opacity-90"
              >
                Send Message
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export const TermsPage: React.FC<{ cmsConfig: CmsSiteConfig }> = ({ cmsConfig }) => (
  <div className="mx-auto max-w-4xl px-6 py-12 space-y-6">
    <div className="border-b border-black/10 pb-6">
      <p className="text-xs font-medium" style={{ color: 'var(--per-accent)' }}>
        Effective {cmsConfig.termsUpdatedDate}
      </p>
      <h1
        className="text-4xl font-semibold"
        style={{ fontFamily: 'var(--per-font-display)', color: 'var(--per-primary)' }}
      >
        Terms and Conditions
      </h1>
    </div>
    <ol className="space-y-4 list-decimal pl-5 text-sm leading-relaxed" style={{ color: 'var(--per-text)' }}>
      {cmsConfig.termsContent.map((clause, index) => (
        <li key={index}>{clause}</li>
      ))}
    </ol>
  </div>
);
