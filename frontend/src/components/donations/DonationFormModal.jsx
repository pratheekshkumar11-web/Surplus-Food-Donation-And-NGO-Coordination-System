import { useEffect, useState } from "react";
import { createDonation, updateDonation } from "../../services/api.js";
import {
  SAFETY_CHECKLIST_LABELS,
  toDateTimeLocalValue,
} from "../../utils/donationFormatters.js";
import { Badge } from "../ui/Badge.jsx";
import Button from "../ui/Button.jsx";
import { Checkbox, Input, Select, Textarea } from "../ui/Input.jsx";
import Modal from "../ui/Modal.jsx";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function buildInitialState(editingDonation, donorProfile) {
  if (editingDonation) {
    return {
      title: editingDonation.title || "",
      description: editingDonation.description || "",
      category: editingDonation.category || "COOKED_MEALS",
      quantity: String(editingDonation.quantity ?? ""),
      quantityUnit: editingDonation.quantityUnit || "portions",
      storageType: editingDonation.storageType || "HOT_INSULATED",
      dietaryTags: (editingDonation.dietaryTags || []).join(", "),
      allergens: editingDonation.allergens || "",
      packagingNotes: editingDonation.packagingNotes || "",
      pickupInstructions: editingDonation.pickupInstructions || "",
      pickupAddress: editingDonation.pickupAddress || "",
      neighborhood: editingDonation.neighborhood || "",
      latitude:
        editingDonation.latitude !== null &&
        editingDonation.latitude !== undefined
          ? String(editingDonation.latitude)
          : "",
      longitude:
        editingDonation.longitude !== null &&
        editingDonation.longitude !== undefined
          ? String(editingDonation.longitude)
          : "",
      preparedAt: toDateTimeLocalValue(editingDonation.preparedAt),
      expiresAt: toDateTimeLocalValue(editingDonation.expiresAt),
      safetyChecklist: {
        hygienicallyPrepared: Boolean(
          editingDonation.safetyChecklist?.hygienicallyPrepared
        ),
        sealedPackaging: Boolean(
          editingDonation.safetyChecklist?.sealedPackaging
        ),
        storedAtSafeTemp: Boolean(
          editingDonation.safetyChecklist?.storedAtSafeTemp
        ),
        withinSafeWindow: Boolean(
          editingDonation.safetyChecklist?.withinSafeWindow
        ),
      },
    };
  }

  const now = new Date();
  const inFourHours = new Date(now.getTime() + 4 * 60 * 60 * 1000);

  return {
    title: "",
    description: "",
    category: "COOKED_MEALS",
    quantity: "",
    quantityUnit: "portions",
    storageType: "HOT_INSULATED",
    dietaryTags: "",
    allergens: "",
    packagingNotes: "",
    pickupInstructions: "",
    pickupAddress: donorProfile?.address || "",
    neighborhood: donorProfile?.neighborhood || "",
    latitude:
      donorProfile?.latitude !== null && donorProfile?.latitude !== undefined
        ? String(donorProfile.latitude)
        : "",
    longitude:
      donorProfile?.longitude !== null && donorProfile?.longitude !== undefined
        ? String(donorProfile.longitude)
        : "",
    preparedAt: toDateTimeLocalValue(now),
    expiresAt: toDateTimeLocalValue(inFourHours),
    safetyChecklist: {
      hygienicallyPrepared: false,
      sealedPackaging: false,
      storedAtSafeTemp: false,
      withinSafeWindow: false,
    },
  };
}

export default function DonationFormModal({
  isOpen,
  onClose,
  editingDonation = null,
  donorProfile = null,
  onSaved,
}) {
  const isEditing = Boolean(editingDonation);

  const [form, setForm] = useState(() =>
    buildInitialState(editingDonation, donorProfile)
  );
  const [imageFile, setImageFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setForm(buildInitialState(editingDonation, donorProfile));
      setImageFile(null);
      setErrors({});
      setServerError("");
    }
  }, [isOpen, editingDonation, donorProfile]);

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    setServerError("");
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: "" }));
    }
  };

  const toggleChecklist = (key, checked) => {
    setForm((prev) => ({
      ...prev,
      safetyChecklist: {
        ...prev.safetyChecklist,
        [key]: checked,
      },
    }));
    if (errors.safetyChecklist) {
      setErrors((prev) => ({ ...prev, safetyChecklist: "" }));
    }
  };

  const handleImageChange = (event) => {
    const file = event.target.files?.[0] || null;
    if (!file) {
      setImageFile(null);
      return;
    }

    if (!ALLOWED_TYPES.has(file.type)) {
      setErrors((prev) => ({
        ...prev,
        image: "Only JPEG, PNG, or WEBP images are permitted.",
      }));
      event.target.value = "";
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setErrors((prev) => ({
        ...prev,
        image: "Image size must not exceed 5 MB.",
      }));
      event.target.value = "";
      return;
    }

    setErrors((prev) => ({ ...prev, image: "" }));
    setImageFile(file);
  };

  const validate = () => {
    const nextErrors = {};
    if (!form.title.trim() || form.title.trim().length < 3) {
      nextErrors.title = "Food name must be at least 3 characters.";
    }
    const qty = Number(form.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      nextErrors.quantity = "Quantity must be greater than 0.";
    }
    if (!form.quantityUnit.trim()) {
      nextErrors.quantityUnit = "Quantity unit is required.";
    }
    if (!form.packagingNotes.trim() || form.packagingNotes.trim().length < 2) {
      nextErrors.packagingNotes = "Packaging details are required.";
    }
    if (!form.pickupAddress.trim() || form.pickupAddress.trim().length < 4) {
      nextErrors.pickupAddress = "Pickup address is required.";
    }

    const prepDate = new Date(form.preparedAt);
    const expDate = new Date(form.expiresAt);
    if (Number.isNaN(prepDate.getTime())) {
      nextErrors.preparedAt = "Enter a valid preparation/availability time.";
    }
    if (Number.isNaN(expDate.getTime())) {
      nextErrors.expiresAt = "Enter a valid expiry deadline.";
    } else {
      if (expDate <= new Date()) {
        nextErrors.expiresAt = "Expiry deadline must be in the future.";
      } else if (!Number.isNaN(prepDate.getTime()) && expDate <= prepDate) {
        nextErrors.expiresAt =
          "Expiry deadline must be after preparation/availability time.";
      }
    }

    const hasLat = form.latitude.trim() !== "";
    const hasLng = form.longitude.trim() !== "";
    if (hasLat !== hasLng) {
      nextErrors[hasLat ? "longitude" : "latitude"] =
        "Provide both latitude and longitude together.";
    }

    const allChecked = SAFETY_CHECKLIST_LABELS.every(
      (item) => form.safetyChecklist[item.key] === true
    );
    if (!allChecked) {
      nextErrors.safetyChecklist =
        "All 4 donor food-safety checklist confirmations are required.";
    }

    return nextErrors;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);
    setServerError("");

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    const formData = new FormData();
    formData.append("title", form.title.trim());
    if (isEditing || form.description.trim()) {
      formData.append("description", form.description.trim());
    }
    formData.append("category", form.category);
    formData.append("quantity", String(Number(form.quantity)));
    formData.append("quantityUnit", form.quantityUnit.trim());
    formData.append("storageType", form.storageType);
    formData.append("dietaryTags", form.dietaryTags.trim());
    if (isEditing || form.allergens.trim()) {
      formData.append("allergens", form.allergens.trim());
    }
    formData.append("packagingNotes", form.packagingNotes.trim());
    if (isEditing || form.pickupInstructions.trim()) {
      formData.append("pickupInstructions", form.pickupInstructions.trim());
    }
    formData.append("pickupAddress", form.pickupAddress.trim());
    if (isEditing || form.neighborhood.trim()) {
      formData.append("neighborhood", form.neighborhood.trim());
    }
    if (form.latitude.trim() !== "" && form.longitude.trim() !== "") {
      formData.append("latitude", form.latitude.trim());
      formData.append("longitude", form.longitude.trim());
    }
    formData.append("preparedAt", new Date(form.preparedAt).toISOString());
    formData.append("expiresAt", new Date(form.expiresAt).toISOString());
    formData.append("safetyChecklist", JSON.stringify(form.safetyChecklist));
    if (imageFile) {
      formData.append("image", imageFile);
    }

    setIsSubmitting(true);
    try {
      const response = isEditing
        ? await updateDonation(editingDonation.id, formData)
        : await createDonation(formData);
      onSaved(response.data.donation);
      onClose();
    } catch (err) {
      if (Array.isArray(err.details) && err.details.length > 0) {
        const mapped = {};
        for (const issue of err.details) {
          if (issue.field && !mapped[issue.field]) {
            mapped[issue.field] = issue.message;
          }
        }
        setErrors((prev) => ({ ...prev, ...mapped }));
      }
      setServerError(err.message || "Failed to save donation.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "Edit Surplus Food Donation" : "Publish Surplus Food Donation"}
      subtitle={
        isEditing
          ? "Update eligible donation details before acceptance or expiration."
          : "Provide accurate quantities, deadlines, packaging, and safety attestations."
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="donation-workflow-form"
            variant="primary"
            disabled={isSubmitting}
          >
            {isSubmitting
              ? isEditing
                ? "Saving Changes..."
                : "Publishing..."
              : isEditing
                ? "Save Donation Changes"
                : "Publish Donation"}
          </Button>
        </>
      }
    >
      <form
        id="donation-workflow-form"
        onSubmit={handleSubmit}
        noValidate
        className="form-stack"
      >
        {serverError && (
          <div className="alert-banner alert-banner--terracotta" role="alert">
            <strong className="text-sm">Validation / Server Error</strong>
            <p className="text-sm text-secondary">{serverError}</p>
          </div>
        )}

        <Input
          label="Food Name / Title"
          required
          placeholder="e.g., Steamed Rice & Lentil Curry Trays"
          value={form.title}
          onChange={(e) => setField("title", e.target.value)}
          error={errors.title}
        />

        <Textarea
          label="Description (Optional)"
          rows={2}
          placeholder="Brief description of dishes or contents."
          value={form.description}
          onChange={(e) => setField("description", e.target.value)}
        />

        <div className="form-grid-2">
          <Select
            label="Food Category"
            required
            value={form.category}
            onChange={(e) => setField("category", e.target.value)}
            options={[
              { value: "COOKED_MEALS", label: "Cooked Meals" },
              { value: "BAKERY_PRODUCE", label: "Bakery & Produce" },
              { value: "PACKAGED_STAPLES", label: "Packaged Staples" },
              { value: "DAIRY_BEVERAGES", label: "Dairy & Beverages" },
              { value: "OTHER", label: "Other Surplus" },
            ]}
          />

          <Select
            label="Storage Requirements"
            required
            value={form.storageType}
            onChange={(e) => setField("storageType", e.target.value)}
            options={[
              { value: "HOT_INSULATED", label: "Hot Insulated (> 60 C)" },
              { value: "REFRIGERATED", label: "Refrigerated (4 C)" },
              { value: "FROZEN", label: "Frozen (-18 C)" },
              { value: "AMBIENT", label: "Ambient / Dry" },
            ]}
          />
        </div>

        <div className="form-grid-2">
          <Input
            label="Quantity"
            type="number"
            step="any"
            min="0.1"
            required
            placeholder="e.g., 50"
            value={form.quantity}
            onChange={(e) => setField("quantity", e.target.value)}
            error={errors.quantity}
          />
          <Select
            label="Quantity Unit"
            required
            value={form.quantityUnit}
            onChange={(e) => setField("quantityUnit", e.target.value)}
            options={[
              { value: "portions", label: "Portions / Meals" },
              { value: "kg", label: "Kilograms (kg)" },
              { value: "trays", label: "Catering Trays" },
              { value: "boxes", label: "Sealed Boxes" },
              { value: "liters", label: "Liters" },
            ]}
            error={errors.quantityUnit}
          />
        </div>

        <div className="form-grid-2">
          <Input
            label="Prepared / Available Time"
            type="datetime-local"
            required
            value={form.preparedAt}
            onChange={(e) => setField("preparedAt", e.target.value)}
            error={errors.preparedAt}
          />
          <Input
            label="Safe-Consumption / Expiry Deadline"
            type="datetime-local"
            required
            value={form.expiresAt}
            onChange={(e) => setField("expiresAt", e.target.value)}
            error={errors.expiresAt}
          />
        </div>

        <Input
          label="Pickup Address"
          required
          value={form.pickupAddress}
          onChange={(e) => setField("pickupAddress", e.target.value)}
          error={errors.pickupAddress}
        />

        <div className="form-grid-2">
          <Input
            label="Neighborhood / Zone (Optional)"
            placeholder="e.g., Indiranagar East"
            value={form.neighborhood}
            onChange={(e) => setField("neighborhood", e.target.value)}
          />
          <Input
            label="Dietary Tags (Optional)"
            placeholder="e.g., Vegetarian, Nut-Free"
            value={form.dietaryTags}
            onChange={(e) => setField("dietaryTags", e.target.value)}
          />
        </div>

        <div className="form-grid-2">
          <Input
            label="Latitude (Optional)"
            type="number"
            step="any"
            value={form.latitude}
            onChange={(e) => setField("latitude", e.target.value)}
            error={errors.latitude}
          />
          <Input
            label="Longitude (Optional)"
            type="number"
            step="any"
            value={form.longitude}
            onChange={(e) => setField("longitude", e.target.value)}
            error={errors.longitude}
          />
        </div>

        <Input
          label="Packaging Information"
          required
          placeholder="e.g., 4 sealed food-grade foil pans"
          value={form.packagingNotes}
          onChange={(e) => setField("packagingNotes", e.target.value)}
          error={errors.packagingNotes}
        />

        <div className="form-grid-2">
          <Input
            label="Allergen Information (If Known)"
            placeholder="e.g., Contains dairy, wheat"
            value={form.allergens}
            onChange={(e) => setField("allergens", e.target.value)}
          />
          <Input
            label="Pickup Instructions (Optional)"
            placeholder="e.g., Service gate behind Block B"
            value={form.pickupInstructions}
            onChange={(e) => setField("pickupInstructions", e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="donation-image-upload" className="field__label">
            Food Photo (Optional, JPEG/PNG/WEBP max 5 MB)
          </label>
          <input
            id="donation-image-upload"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleImageChange}
            className="field__control"
          />
          <span className="field__hint">
            Photos are for packaging reference only and do not verify food safety.
          </span>
          {errors.image && (
            <span className="field__error" role="alert">
              {errors.image}
            </span>
          )}
        </div>

        <fieldset
          style={{
            border: "1px solid var(--border-strong)",
            borderRadius: "var(--radius-md)",
            padding: "0.9rem",
            backgroundColor: "var(--bg-surface-subtle)",
          }}
        >
          <legend className="field__label" style={{ padding: "0 0.35rem" }}>
            <Badge variant="forest">Required</Badge> Donor Food Safety Checklist
          </legend>
          <div className="stack-sm">
            {SAFETY_CHECKLIST_LABELS.map((item) => (
              <Checkbox
                key={item.key}
                label={item.label}
                checked={form.safetyChecklist[item.key]}
                onChange={(e) => toggleChecklist(item.key, e.target.checked)}
              />
            ))}
            {errors.safetyChecklist && (
              <span className="field__error" role="alert">
                {errors.safetyChecklist}
              </span>
            )}
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
