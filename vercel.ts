import { type VercelConfig } from '@vercel/config/v1'

export const config: VercelConfig = {
  framework: 'nextjs',
  fluid: true,
  functions: {
    'src/app/api/**': {
      maxDuration: 30,
    },
  },
  crons: [
    // Ping Supabase every 5 days — free tier pauses after 7 days of inactivity
    { path: '/api/health', schedule: '0 12 */5 * *' },
  ],
}
