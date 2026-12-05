import React, { useMemo, useState } from 'react';
import type {
  CmsSiteConfig,
  CmsThemeConfig,
  GuestReviewRecord,
  PropertyRecord,
  SeasonalOfferRecord,
  StayDuration,
} from '../../../shared/types';
import { computeThemeCssVars } from '../../../shared/services/rbacEnforcement';
import type { PublicRouteMatch } from '../../../shared/utilities/seo';
import { WebsiteHeader } from './components/WebsiteHeader';
import { WebsiteFooter } from './components/WebsiteFooter';
import { HomePage } from './pages/HomePage';
import { PropertiesCatalogPage } from './pages/PropertiesCatalogPage';
import { PropertyDetailPage } from './pages/PropertyDetailPage';
import { OnlineBookingPage, type ConfirmedBookingViewModel } from './pages/OnlineBookingPage';
import { AboutUsPage } from './pages/AboutUsPage';
import { SpecialOffersPage } from './pages/SpecialOffersPage';
import { ContactPage, GalleryPage, NotFoundPage, TermsPage } from './pages/SecondaryPages';

interface BookingWebsiteAppProps {
  cmsConfig: CmsSiteConfig;
  theme: CmsThemeConfig;
  properties: PropertyRecord[];
  reviews: GuestReviewRecord[];
  seasonalOffers: SeasonalOfferRecord[];
  portalRouteSlug: string;
  activePath: string;
  routeMatch: PublicRouteMatch;
  onNavigate: (path: string) => void;
}

export const BookingWebsiteApp: React.FC<BookingWebsiteAppProps> = ({
  cmsConfig,
  theme,
  properties,
  reviews,
  seasonalOffers,
  portalRouteSlug,
  activePath,
  routeMatch,
  onNavigate,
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

  const [confirmedBooking, setConfirmedBooking] = useState<ConfirmedBookingViewModel | null>(null);

  const themeVars = useMemo(() => computeThemeCssVars(theme), [theme]);

  const handleQuickBook = (propertyId: number, offerId?: number) => {
    setConfirmedBooking(null);
    setBookingPrefill({ propertyId, offerId });
    onNavigate('/online-booking');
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

  const renderPage = () => {
    switch (routeMatch.kind) {
      case 'apartments':
        return (
          <PropertiesCatalogPage
            mode="apartments"
            properties={properties}
            searchFilter={searchFilter}
            onViewDetails={(slug) => onNavigate(`/properties/${slug}`)}
            onQuickBook={(id) => handleQuickBook(id)}
            onClearSearch={() => setSearchFilter(null)}
          />
        );

      case 'rooms':
        return (
          <PropertiesCatalogPage
            mode="rooms"
            properties={properties}
            searchFilter={searchFilter}
            onViewDetails={(slug) => onNavigate(`/properties/${slug}`)}
            onQuickBook={(id) => handleQuickBook(id)}
            onClearSearch={() => setSearchFilter(null)}
          />
        );

      case 'offers':
        return (
          <SpecialOffersPage
            offers={seasonalOffers}
            properties={properties}
            onBookOffer={(propertyId, offerId) => handleQuickBook(propertyId, offerId)}
            onNavigate={onNavigate}
          />
        );

      case 'property_detail':
        return (
          <PropertyDetailPage
            property={routeMatch.property}
            onNavigate={onNavigate}
            onProceedToBook={(propertyId, checkInDate, checkOutDate, occupants) => {
              setConfirmedBooking(null);
              setBookingPrefill({ propertyId, checkInDate, checkOutDate, occupants });
              onNavigate('/online-booking');
            }}
          />
        );

      case 'booking':
      case 'booking_confirmation':
        return (
          <OnlineBookingPage
            properties={properties}
            seasonalOffers={seasonalOffers}
            cmsConfig={cmsConfig}
            initialSelection={bookingPrefill}
            confirmedBooking={
              routeMatch.kind === 'booking_confirmation' ? confirmedBooking : null
            }
            onBookingConfirmed={(summary) => {
              setConfirmedBooking(summary);
              onNavigate('/booking-confirmation');
            }}
            onNavigate={onNavigate}
          />
        );

      case 'gallery':
        return <GalleryPage cmsConfig={cmsConfig} />;

      case 'about':
        return <AboutUsPage cmsConfig={cmsConfig} onNavigate={onNavigate} />;

      case 'contact':
        return <ContactPage cmsConfig={cmsConfig} />;

      case 'terms':
        return <TermsPage cmsConfig={cmsConfig} />;

      case 'not_found':
        return <NotFoundPage onNavigate={onNavigate} />;

      case 'home':
      default:
        return (
          <HomePage
            cmsConfig={cmsConfig}
            theme={theme}
            properties={properties}
            reviews={reviews}
            seasonalOffers={seasonalOffers}
            onNavigate={(path) => {
              if (path === '/online-booking') setConfirmedBooking(null);
              onNavigate(path);
            }}
            onSearchAvailability={handleSearchAvailability}
            onQuickBook={handleQuickBook}
          />
        );
    }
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
        cmsConfig={cmsConfig}
        theme={theme}
        portalRouteSlug={portalRouteSlug}
        activePath={activePath}
        onNavigate={(path) => {
          if (path === '/online-booking') setConfirmedBooking(null);
          onNavigate(path);
        }}
      />
      <main className="flex-1">{renderPage()}</main>
      <WebsiteFooter
        cmsConfig={cmsConfig}
        theme={theme}
        portalRouteSlug={portalRouteSlug}
        onNavigate={onNavigate}
      />
    </div>
  );
};
