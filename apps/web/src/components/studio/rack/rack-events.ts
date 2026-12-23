export type RackSectionId = 'patch' | 'effects' | 'sends';

export const OPEN_RACK_SECTION_EVENT = 'velodeck:open-rack-section';

export interface RackSectionRequest {
  section: RackSectionId;
  nonce: number;
}

/** Asks the workspace/rack to reveal and focus a rack section. */
export function requestRackSection(section: RackSectionId): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(OPEN_RACK_SECTION_EVENT, { detail: { section } }),
  );
}
