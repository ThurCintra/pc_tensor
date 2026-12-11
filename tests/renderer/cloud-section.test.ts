// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { DEFAULT_CLOUD_URL, readSavedUrl } from '../../src/renderer/cloud/CloudSection';

describe('CloudSection: endereço do site', () => {
  afterEach(() => window.localStorage.clear());

  it('deve sugerir o site oficial quando o PC nunca foi vinculado', () => {
    expect(DEFAULT_CLOUD_URL).toBe('https://pc-tensor-cloud.vercel.app');
    expect(readSavedUrl()).toBe(DEFAULT_CLOUD_URL);
  });

  it('deve manter o endereço de um vínculo anterior (nuvem própria)', () => {
    window.localStorage.setItem('pc-sentinel-cloud-url', 'https://minha-nuvem.exemplo');
    expect(readSavedUrl()).toBe('https://minha-nuvem.exemplo');
  });
});
