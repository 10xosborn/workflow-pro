// The web QA build's portrait pieces (PLAN.md section 14: a file input stands in for the camera):
// the picker opens the browser's file chooser, and the photo is cut and resized by the browser.
// portrait-file.native.ts is the phone's.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { portraitCrop, portraitResize, type PickedPortrait } from './portrait';

export async function pickPortrait(from: 'camera' | 'photos'): Promise<PickedPortrait> {
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: false, quality: 1 };
  const result = from === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset || asset.width === 0 || asset.height === 0) return { status: 'cancelled' };
  const context = ImageManipulator.manipulate(asset.uri);
  const crop = portraitCrop(asset.width, asset.height);
  context.crop(crop);
  const size = portraitResize(crop.width, crop.height);
  if (size) context.resize(size);
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7 });
  return { status: 'picked', uri: saved.uri };
}

export async function portraitBytes(uri: string): Promise<ArrayBuffer> {
  return (await fetch(uri)).arrayBuffer();
}
