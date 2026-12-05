<?php

declare(strict_types=1);

namespace Per\Services;

use PDO;

final class OfferPricingService
{
    public function __construct(private readonly PDO $pdo) {}

    public function findQualifyingOffer(
        int $propertyId,
        string $checkInDate,
        float $baseRentPkr,
        ?int $requestedOfferId = null
    ): ?array {
        $today = gmdate('Y-m-d');

        $sql = 'SELECT * FROM seasonal_offers
                WHERE is_enabled = 1
                  AND is_published = 1
                  AND start_date <= :checkin1
                  AND expiry_date >= :checkin2
                  AND expiry_date >= :today';
        $params = [
            ':checkin1' => $checkInDate,
            ':checkin2' => $checkInDate,
            ':today' => $today,
        ];

        if ($requestedOfferId !== null) {
            $sql .= ' AND id = :oid';
            $params[':oid'] = $requestedOfferId;
        }

        $sql .= ' ORDER BY discount_value DESC, id DESC';
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);
        $candidates = $stmt->fetchAll();

        $best = null;
        $bestDiscount = 0.0;

        foreach ($candidates as $offer) {
            $applicableIds = json_decode((string) $offer['applicable_property_ids_json'], true);
            if (!is_array($applicableIds)) {
                continue;
            }
            $normalizedIds = array_map('intval', $applicableIds);
            if (!in_array($propertyId, $normalizedIds, true)) {
                continue;
            }

            $discount = 0.0;
            if ($offer['promo_price_pkr'] !== null && (float) $offer['promo_price_pkr'] > 0 && (float) $offer['promo_price_pkr'] < $baseRentPkr) {
                $discount = $baseRentPkr - (float) $offer['promo_price_pkr'];
            } elseif ($offer['discount_type'] === 'percentage') {
                $pct = max(0.0, min(100.0, (float) $offer['discount_value']));
                $discount = round($baseRentPkr * ($pct / 100.0), 2);
            } else {
                $discount = min($baseRentPkr, max(0.0, (float) $offer['discount_value']));
            }

            if ($discount > $bestDiscount) {
                $bestDiscount = $discount;
                $best = [
                    'offerId' => (int) $offer['id'],
                    'offerTitle' => (string) $offer['title'],
                    'discountPkr' => $discount,
                ];
            }
        }

        return $best;
    }
}
