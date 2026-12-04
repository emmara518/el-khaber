/**
 * KYC document picking (camera / gallery).
 *
 * Unlike the square avatar picker, identity documents must keep their
 * full frame — no forced editing and no 1:1 crop. Permission denial and
 * cancellation are honest result states, never exceptions the caller
 * has to guess about.
 */

import * as ImagePicker from 'expo-image-picker';

import type { KycPickedImage } from './kyc-types';

export type KycPhotoPickResult =
  | { readonly outcome: 'picked'; readonly photo: KycPickedImage }
  | { readonly outcome: 'cancelled' }
  | { readonly outcome: 'denied'; readonly messageAr: string };

const DENIED_LIBRARY_AR =
  'تم رفض الوصول إلى الصور. فعّل الإذن من إعدادات الجهاز ثم حاول مجددًا.';
const DENIED_CAMERA_AR =
  'تم رفض الوصول إلى الكاميرا. فعّل الإذن من إعدادات الجهاز ثم حاول مجددًا.';

function extensionForMime(mimeType: string): string {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  return 'jpg';
}

function toPickedImage(asset: {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
  fileSize?: number | null;
}): KycPickedImage {
  const mimeType = asset.mimeType ?? 'image/jpeg';
  const fileName =
    asset.fileName !== undefined && asset.fileName !== null && asset.fileName.length > 0
      ? asset.fileName
      : `kyc-document.${extensionForMime(mimeType)}`;
  return {
    uri: asset.uri,
    fileName,
    mimeType,
    sizeBytes: asset.fileSize ?? null,
  };
}

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ImagePicker.MediaTypeOptions.Images,
  // Identity documents must not be cropped.
  allowsEditing: false,
  quality: 0.8,
  exif: false,
  // iOS: transcode HEIC library assets to a compatible image so the
  // server's JPEG/PNG/WebP allowlist is always satisfiable.
  preferredAssetRepresentationMode:
    ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
};

export async function pickKycImageFromLibrary(): Promise<KycPhotoPickResult> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return { outcome: 'denied', messageAr: DENIED_LIBRARY_AR };
  }
  const result = await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS);
  if (result.canceled || result.assets.length === 0) {
    return { outcome: 'cancelled' };
  }
  const first = result.assets[0];
  if (first === undefined) {
    return { outcome: 'cancelled' };
  }
  return { outcome: 'picked', photo: toPickedImage(first) };
}

export async function takeKycImageWithCamera(): Promise<KycPhotoPickResult> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    return { outcome: 'denied', messageAr: DENIED_CAMERA_AR };
  }
  const result = await ImagePicker.launchCameraAsync(PICKER_OPTIONS);
  if (result.canceled || result.assets.length === 0) {
    return { outcome: 'cancelled' };
  }
  const first = result.assets[0];
  if (first === undefined) {
    return { outcome: 'cancelled' };
  }
  return { outcome: 'picked', photo: toPickedImage(first) };
}
