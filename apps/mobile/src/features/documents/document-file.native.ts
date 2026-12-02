// A document photo's phone pieces (slice 1.3, step 5): the camera, the front camera for the selfie,
// or the photos, through the system picker; then the photo resized and re-encoded as JPEG
// (document-photo.ts), and its bytes for the upload. document-file.ts gives the web QA build's.
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { documentResize, type PhotoSource, type PickedPhoto } from './document-photo';

async function shape(asset: { uri: string; width: number; height: number }): Promise<string> {
  const context = ImageManipulator.manipulate(asset.uri);
  const size = documentResize(asset.width, asset.height);
  if (size) context.resize(size);
  const image = await context.renderAsync();
  const result = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.75 });
  return result.uri;
}

/** A photo for a document, already resized and re-encoded; nothing when the worker backs out. */
export async function pickDocumentPhoto(from: PhotoSource): Promise<PickedPhoto> {
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 1,
    exif: false,
    // The selfie is taken live, with the front camera; it never comes from the photos (SR-27).
    cameraType: from === 'selfie' ? ImagePicker.CameraType.front : ImagePicker.CameraType.back,
  };
  if (from !== 'photos') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return { status: 'denied' };
  }
  const result = from === 'photos' ? await ImagePicker.launchImageLibraryAsync(options) : await ImagePicker.launchCameraAsync(options);
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset || asset.width === 0 || asset.height === 0) return { status: 'cancelled' };
  return { status: 'picked', uri: await shape(asset) };
}

export const documentBytes = (uri: string): Promise<ArrayBuffer> => new File(uri).arrayBuffer();
