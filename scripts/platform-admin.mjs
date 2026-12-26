// Gives or removes access to the platform panel (/plataforma). The account must already exist (sign up first).
//   pnpm platform:admin list
//   pnpm platform:admin add tu@email.com
//   pnpm platform:admin remove tu@email.com
import pg from 'pg'

const [action, rawEmail] = process.argv.slice(2)
const email = rawEmail?.trim().toLowerCase()
if (!['list', 'add', 'remove'].includes(action) || (action !== 'list' && !email)) {
  console.error('Uso: pnpm platform:admin list | add <email> | remove <email>')
  process.exit(1)
}
const url = process.env.POSTGRES_URL_NON_POOLING
if (!url) throw new Error('POSTGRES_URL_NON_POOLING is not set')

const client = new pg.Client({ connectionString: url.replace(/[?&]sslmode=[^&]*/, ''), ssl: { rejectUnauthorized: false } })
await client.connect()
try {
  if (action !== 'list') {
    const { rows } = await client.query('select id from auth.users where lower(email) = $1', [email])
    if (rows.length === 0) throw new Error(`No existe una cuenta con el email ${email}. Creala primero en /auth/sign-up.`)
    await client.query(
      action === 'add'
        ? 'insert into public.platform_admins (user_id) values ($1) on conflict do nothing'
        : 'delete from public.platform_admins where user_id = $1',
      [rows[0].id],
    )
  }
  const { rows } = await client.query('select u.email from public.platform_admins a join auth.users u on u.id = a.user_id order by a.created_at')
  console.log('Administradores de la plataforma:', rows.map((r) => r.email).join(', ') || 'ninguno')
} finally {
  await client.end()
}
