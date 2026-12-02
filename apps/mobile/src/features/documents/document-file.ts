// The web QA build's document photo pieces (PLAN.md section 14: a file input stands in for the
// camera): the picker opens the browser's file chooser, and the browser resizes and re-encodes the
// photo. document-file.native.ts is the phone's.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { documentResize, type PhotoSource, type PickedPhoto } from './document-photo';

export async function pickDocumentPhoto(from: PhotoSource): Promise<PickedPhoto> {
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: false, quality: 1 };
  const result = from === 'photos' ? await ImagePicker.launchImageLibraryAsync(options) : await ImagePicker.launchCameraAsync(options);
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset || asset.width === 0 || asset.height === 0) return { status: 'cancelled' };
  const context = ImageManipulator.manipulate(asset.uri);
  const size = documentResize(asset.width, asset.height);
  if (size) context.resize(size);
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.75 });
  return { status: 'picked', uri: saved.uri };
}

export async function documentBytes(uri: string): Promise<ArrayBuffer> {
  return (await fetch(uri)).arrayBuffer();
}
