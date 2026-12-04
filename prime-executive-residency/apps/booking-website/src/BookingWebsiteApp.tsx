import React, { useMemo, useState } from 'react';
import type { BookingRecord, PublicBookingRequestPayload, StayDuration } from '../../../shared/types';
import { computeThemeCssVars } from '../../../shared/services/rbacEnforcement';
import type { ResidencyEcosystemState } from '../../../shared/services/residencyStore';
import { WebsiteHeader } from './components/WebsiteHeader';
import { WebsiteFooter } from './components/WebsiteFooter';
import { HomePage } from './pages/HomePage';
import { PropertiesCatalogPage } from './pages/PropertiesCatalogPage';
import { PropertyDetailPage } from './pages/PropertyDetailPage';
import { OnlineBookingPage } from './pages/OnlineBookingPage';
import { AboutUsPage } from './pages/AboutUsPage';
import { SpecialOffersPage } from './pages/SpecialOffersPage';
import { ContactPage, GalleryPage, TermsPage } from './pages/SecondaryPages';

interface BookingWebsiteAppProps {
  ecosystemState: ResidencyEcosystemState;
  activePath: string;
  onNavigate: (path: string) => void;
  onCreateBooking: (
    payload: PublicBookingRequestPayload
  ) => { ok: true; booking: BookingRecord } | { ok: false; errors: Record<string, string> };
}

export const BookingWebsiteApp: React.FC<BookingWebsiteAppProps> = ({
  ecosystemState,
  activePath,
  onNavigate,
  onCreateBooking,
}) => {
  const [searchFilter, setSearchFilter] = useState<{
    checkInDate: string;
    checkOutDate: string;
    durationType: StayDuration;
    occupants: number;
  } | null>(null);

  const [bookingPrefill, setBookingPrefill] = useState<{
    propertyId?: number;
    offerId?: number;
    checkInDate?: string;
    checkOutDate?: string;
    durationType?: StayDuration;
    occupants?: number;
  }>({});

  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);

  const themeVars = useMemo(
    () => computeThemeCssVars(ecosystemState.publishedTheme),
    [ecosystemState.publishedTheme]
  );

  const handleQuickBook = (propertyId: number, offerId?: number) => {
    setConfirmedBooking(null);
    setBookingPrefill({ propertyId, offerId });
    onNavigate('/booking');
  };

  const handleSearchAvailability = (params: {
    checkInDate: string;
    checkOutDate: string;
    durationType: StayDuration;
    occupants: number;
  }) => {
    setSearchFilter(params);
    onNavigate('/apartments');
  };

  const handleBookSubmit = (payload: PublicBookingRequestPayload) => {
    const res = onCreateBooking(payload);
    if (res.ok) {
      setConfirmedBooking(res.booking);
      onNavigate('/confirmation');
    }
    return res;
  };

  const renderPage = () => {
    if (activePath === '/apartments') {
      return (
        <PropertiesCatalogPage
          mode="apartments"
          properties={ecosystemState.properties}
          searchFilter={searchFilter}
          onViewDetails={(slug) => onNavigate(`/property/${slug}`)}
          onQuickBook={(id) => handleQuickBook(id)}
          onClearSearch={() => setSearchFilter(null)}
        />
      );
    }

    if (activePath === '/rooms') {
      return (
        <PropertiesCatalogPage
          mode="rooms"
          properties={ecosystemState.properties}
          searchFilter={searchFilter}
          onViewDetails={(slug) => onNavigate(`/property/${slug}`)}
          onQuickBook={(id) => handleQuickBook(id)}
          onClearSearch={() => setSearchFilter(null)}
        />
      );
    }

    if (activePath === '/offers') {
      return (
        <SpecialOffersPage
          offers={ecosystemState.seasonalOffers}
          properties={ecosystemState.properties}
          onBookOffer={(propertyId, offerId) => handleQuickBook(propertyId, offerId)}
          onNavigate={onNavigate}
        />
      );
    }

    if (activePath.startsWith('/property/')) {
      const slug = activePath.replace('/property/', '');
      const prop = ecosystemState.properties.find((p) => p.slug === slug);
      if (prop) {
        return (
          <PropertyDetailPage
            property={prop}
            ecosystemState={ecosystemState}
            onBack={() => onNavigate(prop.category === 'single_room' ? '/rooms' : '/apartments')}
            onProceedToBook={(propertyId, checkInDate, checkOutDate, occupants) => {
              setConfirmedBooking(null);
              setBookingPrefill({ propertyId, checkInDate, checkOutDate, occupants });
              onNavigate('/booking');
            }}
          />
        );
      }
    }

    if (activePath === '/booking' || activePath === '/confirmation') {
      return (
        <OnlineBookingPage
          properties={ecosystemState.properties}
          ecosystemState={ecosystemState}
          initialSelection={bookingPrefill}
          confirmedBooking={activePath === '/confirmation' ? confirmedBooking : null}
          onSubmitBooking={handleBookSubmit}
          onNavigate={onNavigate}
        />
      );
    }

    if (activePath === '/gallery') return <GalleryPage cmsConfig={ecosystemState.cmsConfig} />;
    if (activePath === '/about' || activePath === '/facilities') {
      return <AboutUsPage cmsConfig={ecosystemState.cmsConfig} onNavigate={onNavigate} />;
    }
    if (activePath === '/contact') return <ContactPage cmsConfig={ecosystemState.cmsConfig} />;
    if (activePath === '/terms') return <TermsPage cmsConfig={ecosystemState.cmsConfig} />;

    return (
      <HomePage
        cmsConfig={ecosystemState.cmsConfig}
        theme={ecosystemState.publishedTheme}
        properties={ecosystemState.properties}
        reviews={ecosystemState.reviews}
        seasonalOffers={ecosystemState.seasonalOffers}
        onNavigate={(path) => {
          if (path === '/booking') setConfirmedBooking(null);
          onNavigate(path);
        }}
        onSearchAvailability={handleSearchAvailability}
        onQuickBook={handleQuickBook}
      />
    );
  };

  return (
    <div
      style={{
        ...(themeVars as React.CSSProperties),
        backgroundColor: 'var(--per-bg)',
        color: 'var(--per-text)',
        fontFamily: 'var(--per-font-body)',
        fontSize: 'var(--per-body-size)',
      }}
      className="flex min-h-screen flex-col transition-colors"
    >
      <WebsiteHeader
        cmsConfig={ecosystemState.cmsConfig}
        theme={ecosystemState.publishedTheme}
        portalRouteSlug={ecosystemState.systemSettings.portalRouteSlug}
        activePath={activePath}
        onNavigate={(path) => {
          if (path === '/booking') setConfirmedBooking(null);
          onNavigate(path);
        }}
      />
      <main className="flex-1">{renderPage()}</main>
      <WebsiteFooter
        cmsConfig={ecosystemState.cmsConfig}
        theme={ecosystemState.publishedTheme}
        portalRouteSlug={ecosystemState.systemSettings.portalRouteSlug}
        onNavigate={onNavigate}
      />
    </div>
  );
};
