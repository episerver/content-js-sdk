import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  async redirects() {
    return [{ source: '/', destination: '/en/home', permanent: false }];
  },
};

export default nextConfig;
