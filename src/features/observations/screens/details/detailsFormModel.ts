import { getCatalogues, isCatalogueAvailable } from '../../capture/stepDetailsCatalogue';
import type { Catalogue } from '../../capture/stepDetailsCatalogue';
import type { DetailsFormCatalogue, DetailsFormText } from './DetailsForm';
import type { Translate } from './detailsReviewText';

/**
 * The words and the lists the Disease & Symptoms form needs, built from the translation function. Shared by the capture wizard's
 * Step 4 and the Review Requests revision, so both show exactly the same labels. PURE: no React.
 */
export function buildDetailsFormText(t: Translate): DetailsFormText {
  return {
    requiredLabel: t('auth.common.required'),
    select: t('details.select'),
    suspectedIssue: t('details.fields.suspectedIssue'),
    suspectedIssueOther: t('details.fields.suspectedIssueOther'),
    severity: t('details.fields.severity'),
    symptoms: t('details.fields.symptoms'),
    symptomsUnavailableTitle: t('details.symptomsUnavailableTitle'),
    symptomsUnavailableBody: t('details.symptomsUnavailableBody'),
    leafSurface: t('details.fields.leafSurface'),
    spreadPattern: t('details.fields.spreadPattern'),
    lesionColour: t('details.fields.lesionColour'),
    lesionColourOther: t('details.fields.lesionColourOther'),
    affectedArea: t('details.fields.affectedArea'),
    notes: t('details.fields.notes'),
    provisionalNote: t('details.provisionalNote'),
    moreDetails: t('details.moreDetails'),
    pickerConfirm: t('details.picker.confirm'),
    pickerCancel: t('details.picker.cancel'),
    pickerClose: t('details.picker.close'),
    pickerEmpty: t('details.picker.empty'),
    pickerClear: t('details.picker.clear'),
    characterCount: (current, max) => t('details.characterCount', { current, max }),
  };
}

export function buildFormCatalogues(t: Translate) {
  const catalogues = getCatalogues();
  const asForm = (catalogue: Catalogue): DetailsFormCatalogue => ({
    available: isCatalogueAvailable(catalogue),
    options: catalogue.entries.map(entry => ({ code: entry.code, label: t(entry.labelKey) })),
  });
  return {
    suspectedIssue: asForm(catalogues.suspectedIssue),
    severity: asForm(catalogues.severity),
    symptoms: asForm(catalogues.symptoms),
    leafSurface: asForm(catalogues.leafSurface),
    spreadPattern: asForm(catalogues.spreadPattern),
    lesionColour: asForm(catalogues.lesionColour),
  };
}
