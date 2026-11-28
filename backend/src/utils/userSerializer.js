/**
 * Explicitly construct public/private user DTOs using allow-lists so
 * passwordHash and tokenVersion are never exposed in API responses.
 */
import { normalizeNotificationPreferences } from "../services/notification.service.js";

export function serializeUser(user) {
  if (!user) {
    return null;
  }

  const base = {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone ?? null,
    role: user.role,
    accountStatus: user.accountStatus,
    isActive: user.isActive,
    notificationPreferences: normalizeNotificationPreferences(
      user.notificationPreferences
    ),
    lastLoginAt: user.lastLoginAt ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };

  if (user.donorProfile) {
    base.donorProfile = {
      id: user.donorProfile.id,
      organizationName: user.donorProfile.organizationName,
      donorType: user.donorProfile.donorType,
      address: user.donorProfile.address,
      neighborhood: user.donorProfile.neighborhood ?? null,
      city: user.donorProfile.city ?? null,
      latitude: user.donorProfile.latitude ?? null,
      longitude: user.donorProfile.longitude ?? null,
      fssaiOrLicenseId: user.donorProfile.fssaiOrLicenseId ?? null,
      verificationStatus: user.donorProfile.verificationStatus ?? "PENDING",
      verifiedAt: user.donorProfile.verifiedAt ?? null,
      verificationNotes: user.donorProfile.verificationNotes ?? null,
    };
  }

  if (user.ngoProfile) {
    base.ngoProfile = {
      id: user.ngoProfile.id,
      organizationName: user.ngoProfile.organizationName,
      contactPerson: user.ngoProfile.contactPerson,
      registrationNumber: user.ngoProfile.registrationNumber ?? null,
      verificationStatus: user.ngoProfile.verificationStatus,
      verifiedAt: user.ngoProfile.verifiedAt ?? null,
      verificationNotes: user.ngoProfile.verificationNotes ?? null,
      dailyMealCapacity: user.ngoProfile.dailyMealCapacity ?? null,
      hasColdStorage: user.ngoProfile.hasColdStorage,
      preferredCategories: user.ngoProfile.preferredCategories ?? [],
      currentFoodRequirement: user.ngoProfile.currentFoodRequirement ?? null,
      requiredQuantity: user.ngoProfile.requiredQuantity ?? null,
      address: user.ngoProfile.address,
      serviceArea: user.ngoProfile.serviceArea,
      neighborhood: user.ngoProfile.neighborhood ?? null,
      city: user.ngoProfile.city ?? null,
      latitude: user.ngoProfile.latitude ?? null,
      longitude: user.ngoProfile.longitude ?? null,
    };
  }

  if (user.volunteerProfile) {
    base.volunteerProfile = {
      id: user.volunteerProfile.id,
      vehicleType: user.volunteerProfile.vehicleType ?? null,
      address: user.volunteerProfile.address ?? null,
      serviceArea: user.volunteerProfile.serviceArea,
      serviceNeighborhood: user.volunteerProfile.serviceNeighborhood ?? null,
      city: user.volunteerProfile.city ?? null,
      isAvailable: user.volunteerProfile.isAvailable,
      currentLatitude: user.volunteerProfile.currentLatitude ?? null,
      currentLongitude: user.volunteerProfile.currentLongitude ?? null,
    };
  }

  return base;
}
