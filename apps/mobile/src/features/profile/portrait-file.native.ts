// The portrait's phone pieces (slice 1.2, step 4): the camera or the photos, through the system
// picker, then the photo cut to 3:4 and resized (portrait.ts), and its bytes for the upload.
// portrait-file.ts gives the web QA build's.
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { portraitCrop, portraitResize, type PickedPortrait } from './portrait';

async function shape(asset: { uri: string; width: number; height: number }): Promise<string> {
  const context = ImageManipulator.manipulate(asset.uri);
  const crop = portraitCrop(asset.width, asset.height);
  context.crop(crop);
  const size = portraitResize(crop.width, crop.height);
  if (size) context.resize(size);
  const image = await context.renderAsync();
  const result = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7 });
  return result.uri;
}

/** A portrait from the camera or the photos, already cut and resized; nothing when the worker backs out. */
export async function pickPortrait(from: 'camera' | 'photos'): Promise<PickedPortrait> {
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: false, quality: 1, exif: false };
  if (from === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return { status: 'denied' };
  }
  const result = from === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset || asset.width === 0 || asset.height === 0) return { status: 'cancelled' };
  return { status: 'picked', uri: await shape(asset) };
}

export const portraitBytes = (uri: string): Promise<ArrayBuffer> => new File(uri).arrayBuffer();
