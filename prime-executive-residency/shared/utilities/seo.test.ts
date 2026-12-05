import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_CMS_CONFIG, INITIAL_PROPERTIES } from '../data/initialInventory';
import type { GuestReviewRecord, SeasonalOfferRecord } from '../types';
import {
  buildPageSeoMetadata,
  buildStructuredDataGraph,
  classifyPublicRoute,
  normalizePathname,
  resolveLegacyRedirect,
} from './seo';

describe('Public History Routing & SEO Metadata', () => {
  it('normalizes pathnames, trailing slashes, and legacy hash routes', () => {
    assert.equal(normalizePathname('/'), '/');
    assert.equal(normalizePathname('/about-us/'), '/about-us');
    assert.equal(normalizePathname('#/special-offers?ref=hero'), '/special-offers');
    assert.equal(normalizePathname('rooms/'), '/rooms');
  });

  it('resolves static legacy redirects, property redirects, and dynamic CMS redirects', () => {
    assert.equal(resolveLegacyRedirect('/facilities').redirectTo, '/about-us');
    assert.equal(resolveLegacyRedirect('/offers').redirectTo, '/special-offers');
    assert.equal(resolveLegacyRedirect('/booking').redirectTo, '/online-booking');
    assert.equal(resolveLegacyRedirect('/property/apartment-1').redirectTo, '/properties/apartment-1');
    assert.equal(
      resolveLegacyRedirect('/old-promo', [{ id: '1', fromPath: '/old-promo', toPath: '/special-offers' }]).redirectTo,
      '/special-offers'
    );
    assert.equal(resolveLegacyRedirect('/apartments').redirectTo, null);
  });

  it('classifies valid public routes, active properties, and unknown routes as 404', () => {
    assert.equal(classifyPublicRoute('/', INITIAL_PROPERTIES).kind, 'home');
    assert.equal(classifyPublicRoute('/about-us', INITIAL_PROPERTIES).kind, 'about');
    assert.equal(classifyPublicRoute('/online-booking', INITIAL_PROPERTIES).kind, 'booking');

    const propMatch = classifyPublicRoute('/properties/apartment-1', INITIAL_PROPERTIES);
    assert.equal(propMatch.kind, 'property_detail');
    if (propMatch.kind === 'property_detail') {
      assert.equal(propMatch.property.slug, 'apartment-1');
    }

    assert.equal(classifyPublicRoute('/properties/nonexistent-unit', INITIAL_PROPERTIES).kind, 'not_found');
    assert.equal(classifyPublicRoute('/random-unknown-page', INITIAL_PROPERTIES).kind, 'not_found');
  });

  it('marks 404 and private portal routes with noindex, nofollow', () => {
    const portalMeta = buildPageSeoMetadata({
      routeMatch: { kind: 'home' },
      cleanPath: '/per-management-access',
      cmsConfig: INITIAL_CMS_CONFIG,
      isPortalView: true,
    });
    assert.equal(portalMeta.robots, 'noindex, nofollow');

    const notFoundMeta = buildPageSeoMetadata({
      routeMatch: { kind: 'not_found' },
      cleanPath: '/missing',
      cmsConfig: INITIAL_CMS_CONFIG,
    });
    assert.equal(notFoundMeta.statusCode, 404);
    assert.equal(notFoundMeta.robots, 'noindex, nofollow');
  });

  it('never fabricates AggregateRating or Review JSON-LD when zero approved reviews exist', () => {
    const meta = buildPageSeoMetadata({
      routeMatch: { kind: 'home' },
      cleanPath: '/',
      cmsConfig: INITIAL_CMS_CONFIG,
    });

    const emptyGraph = buildStructuredDataGraph({
      cmsConfig: INITIAL_CMS_CONFIG,
      meta,
      routeMatch: { kind: 'home' },
      publishedReviews: [],
      activeOffers: [],
    });

    const nodesEmpty = (emptyGraph['@graph'] ?? []) as Array<Record<string, unknown>>;
    const lodgingEmpty = nodesEmpty.find((n) => n['@type'] === 'LodgingBusiness');
    assert.ok(lodgingEmpty);
    assert.equal(lodgingEmpty.aggregateRating, undefined);
    assert.equal(lodgingEmpty.review, undefined);

    const realReview: GuestReviewRecord = {
      id: 1,
      guestName: 'Verified Corporate Resident',
      rating: 5,
      reviewText: 'Clean apartment and reliable backup power.',
      stayUnitLabel: 'Apartment 1',
      reviewDate: '2026-10-12',
      isApproved: true,
      isPublished: true,
      createdAt: '2026-10-12T00:00:00Z',
      updatedAt: '2026-10-12T00:00:00Z',
    };

    const withReviewsGraph = buildStructuredDataGraph({
      cmsConfig: INITIAL_CMS_CONFIG,
      meta,
      routeMatch: { kind: 'home' },
      publishedReviews: [realReview],
      activeOffers: [],
    });
    const nodesWithRev = (withReviewsGraph['@graph'] ?? []) as Array<Record<string, unknown>>;
    const lodgingWithRev = nodesWithRev.find((n) => n['@type'] === 'LodgingBusiness');
    assert.ok(lodgingWithRev?.aggregateRating);
    assert.ok(Array.isArray(lodgingWithRev?.review));
  });

  it('emits Offer JSON-LD entries only on /special-offers when active offers exist', () => {
    const offersMeta = buildPageSeoMetadata({
      routeMatch: { kind: 'offers' },
      cleanPath: '/special-offers',
      cmsConfig: INITIAL_CMS_CONFIG,
    });
    const offer: SeasonalOfferRecord = {
      id: 10,
      slug: 'winter-executive-stay',
      title: 'Winter Executive Stay',
      description: '10% discount on monthly apartment reservations.',
      bannerImageUrl: '',
      applicablePropertyIds: [1],
      discountType: 'percentage',
      discountValue: 10,
      promoPricePkr: 85500,
      startDate: '2026-11-01',
      expiryDate: '2027-02-28',
      termsText: 'Valid for monthly stays',
      isEnabled: true,
      isPublished: true,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    };

    const graph = buildStructuredDataGraph({
      cmsConfig: INITIAL_CMS_CONFIG,
      meta: offersMeta,
      routeMatch: { kind: 'offers' },
      publishedReviews: [],
      activeOffers: [offer],
    });
    const nodes = (graph['@graph'] ?? []) as Array<Record<string, unknown>>;
    const offerNodes = nodes.filter((n) => n['@type'] === 'Offer');
    assert.equal(offerNodes.length, 1);
    assert.equal(offerNodes[0].name, 'Winter Executive Stay');
  });
});
