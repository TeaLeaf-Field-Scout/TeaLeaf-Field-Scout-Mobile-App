// DEBUG ONLY. Loaded through `require` inside a `__DEV__` check (see CaptureReviewScreen). Not part of the app.
import React, { useState } from 'react';
import { View } from 'react-native';
import { Button } from '../../components/buttons/Button';
import { AppText } from '../../components/common/AppText';
import { useCaptureState } from '../../features/observations/capture/useCaptureSession';
import { captureService } from '../../services/api/captureService';

/**
 * DEVELOPMENT HARNESS ACTION (mobile P0 slice 3): creates the pending submission on the Capture development harness from the
 * current capture session (route 1), then reads the receipt (route 5), and shows status, state and ids. Synthetic data only.
 * It never shows the token, a coordinate or a path. Pressing it again re-sends the SAME operation (same key, same body).
 */
export function CreateReceiptDevPanel() {
  const state = useCaptureState();
  const [lines, setLines] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const session = state.kind === 'active' ? state.session : null;

  async function run() {
    if (!session || busy) return;
    setBusy(true);
    const out: string[] = [];
    const created = await captureService.createPendingSubmission(session);
    if (!created.ok) {
      out.push(
        created.kind === 'local'
          ? `create: not sent (${created.reason})`
          : `create: failed class=${created.failure.class} code=${created.failure.code} status=${created.failure.status ?? '-'}`,
      );
    } else {
      out.push(`create: HTTP ${created.status} state=${created.receipt.state}`);
      out.push(`clientId=${created.receipt.clientId}`);
      out.push(
        `generation=${created.receipt.generation} manifest=${created.receipt.manifestVersion} version=${created.receipt.submissionVersion}`,
      );
      const receipt = await captureService.getReceipt(created.receipt.clientId);
      if (!receipt.ok) {
        out.push(`receipt: failed class=${receipt.failure.class} code=${receipt.failure.code} status=${receipt.failure.status ?? '-'}`);
      } else {
        out.push(`receipt: HTTP ${receipt.status} state=${receipt.receipt.state} expiresAt=${receipt.receipt.expiresAt ?? 'null'}`);
        receipt.receipt.images.forEach(image => out.push(`image ${image.clientImageId} status=${image.status} imageId=${image.imageId ?? 'null'}`));
      }
    }
    setLines(out);
    setBusy(false);
  }

  return (
    <View testID="dev-create-receipt-panel">
      <AppText variant="bodySmall" color="secondary">
        DEVELOPMENT HARNESS ACTION (not part of the app): create the pending submission, then read the receipt. No upload, no finalize.
      </AppText>
      <Button testID="dev-create-receipt" variant="secondary" label="DEV: create + receipt" fullWidth disabled={!session || busy} onPress={run} />
      {lines.map((line, index) => (
        <AppText key={index} variant="bodySmall" testID={`dev-create-receipt-line-${index}`}>
          {line}
        </AppText>
      ))}
    </View>
  );
}
