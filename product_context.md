# Product Context — eznodejs-be

Tài liệu này giải thích **toàn bộ backend** bạn đang học: NestJS, TypeScript, Prisma, JWT, và các package liên quan. Đọc theo thứ tự từ trên xuống nếu bạn mới bắt đầu.

---

## 1. Dự án này là gì?

**eznodejs-be** là API backend (REST) cho ứng dụng quản lý người dùng với:

- Đăng ký / đăng nhập (JWT)
- Quản lý user có **phân quyền theo role** (ADMIN / USER)
- CRUD user (cần đăng nhập + guard theo role)
- Danh sách user **có phân trang** (`page`, `limit`)
- PostgreSQL làm database
- Kiến trúc **feature-based** (chia theo tính năng: `auth`, `user`, không nhét hết vào một file)

Server chạy bằng **NestJS** + **Fastify** (thay vì Express mặc định — nhanh hơn, API tương tự).

URL mặc định sau khi chạy:

```
http://localhost:3000/api
```

Prefix `api` lấy từ biến môi trường `API_PREFIX`.

---

## 2. Công nghệ chính (stack)

| Công nghệ | Vai trò |
|-----------|---------|
| **NestJS** | Framework backend: module, DI (dependency injection), guard, interceptor |
| **TypeScript** | JavaScript có kiểu dữ liệu — bắt lỗi sớm khi code |
| **Fastify** | HTTP server (Nest “ bọc” Fastify qua `@nestjs/platform-fastify`) |
| **Prisma 7** | ORM: schema DB, migration, client truy vấn type-safe |
| **PostgreSQL** | Database quan hệ |
| **JWT** (`@nestjs/jwt`) | Token đăng nhập, không cần session server |
| **Passport** | Chiến lược xác thực (project có `JwtStrategy`, song song với `JwtAuthGuard`) |
| **bcrypt** | Hash mật khẩu — không lưu plain text |
| **class-validator** + **ValidationPipe** | Validate body/query khi request vào |
| **Joi** + **@nestjs/config** | Đọc `.env`, validate biến môi trường khi khởi động |
| **RxJS** | Nest dùng Observable cho interceptor/pipe (bạn ít viết trực tiếp) |

---

## 3. Cấu trúc thư mục

```
eznodejs-be/
├── prisma/
│   ├── schema.prisma          # Định nghĩa bảng User, enum Role
│   └── migrations/            # Lịch sử thay đổi DB (SQL)
├── generated/prisma/          # Client Prisma sinh ra (KHÔNG sửa tay)
├── src/
│   ├── main.ts                # Điểm vào app — bootstrap server
│   ├── app.module.ts          # Module gốc — ghép mọi thứ
│   ├── core/                  # Hạ tầng dùng chung
│   │   ├── config/            # .env, app.config
│   │   ├── database/          # PrismaService, PrismaModule
│   │   └── common/            # Guard, filter, interceptor, decorator, types
│   │       ├── decorators/    # @Public(), @CurrentUser(), @Roles()
│   │       ├── guards/        # JwtAuthGuard, RolesGuard, SelfOrAdminGuard
│   │       ├── types/         # JwtPayload
│   │       ├── interceptors/
│   │       └── exceptions/
│   ├── modules/
│   │   ├── auth/              # signup, login, profile
│   │   └── user/              # CRUD user + phân trang + phân quyền
│   │       └── dto/           # QueryUsersDto, UpdateUserDto
│   └── shared/
│       └── mailer/            # Gửi email (template Handlebars)
├── .env                       # Biến môi trường (không commit secret thật)
├── prisma.config.ts           # Cấu hình CLI Prisma 7
└── dist/                      # Code sau khi build (JavaScript)
```

**Ý nghĩa “feature architecture”:**

- `core/` = thứ mọi module cần (DB, config, bảo mật chung)
- `modules/auth`, `modules/user` = từng nghiệp vụ riêng (controller + service + module)
- `shared/` = dùng lại nhiều nơi (mail)

---

## 4. NestJS — khái niệm cần nhớ

### 4.1 Module (`@Module`)

Khối Lego: khai báo **imports**, **controllers**, **providers**.

- **Controller**: nhận HTTP request, gọi service
- **Provider / Service** (`@Injectable()`): logic nghiệp vụ, truy DB
- **imports**: module khác cần dùng (ví dụ `PrismaModule`, `AuthModule`)

`AppModule` là module gốc — Nest load từ đây.

### 4.2 Dependency Injection (DI)

Bạn **không** `new AuthService()` trong controller. Nest tự inject:

```typescript
constructor(private authService: AuthService) {}
```

Nest tạo một instance (singleton trong scope module) và truyền vào. Lợi ích: dễ test, dễ thay implementation.

### 4.3 Request lifecycle (thứ tự xử lý)

```
Client HTTP request
    ↓
Middleware (Fastify: helmet, cors, compression — trong main.ts)
    ↓
Global Guard (JwtAuthGuard — trừ route @Public())
    ↓
Route Guard (tuỳ route: RolesGuard, SelfOrAdminGuard)
    ↓
Interceptor (TransformInterceptor — bọc response)
    ↓
Pipe (ValidationPipe — validate DTO)
    ↓
Controller method
    ↓
Service → Prisma → PostgreSQL
    ↓
Interceptor (format response)
    ↓
Exception Filter (nếu có lỗi HttpException)
    ↓
Client nhận JSON
```

### 4.4 Decorator thường gặp

| Decorator | Ý nghĩa |
|-----------|---------|
| `@Controller('auth')` | Nhóm route prefix `/auth` |
| `@Get()`, `@Post()` | Method HTTP |
| `@Body()` | Body JSON → object (thường là DTO) |
| `@Param('id')` | Tham số URL |
| `@Injectable()` | Class có thể inject |
| `@Public()` | Custom — bỏ qua JWT guard |
| `@CurrentUser()` | Custom — lấy `request.user` từ JWT |
| `@Roles(Role.ADMIN)` | Custom — yêu cầu role (dùng kèm `RolesGuard`) |
| `@UseGuards(...)` | Gắn guard bổ sung trên route (sau JWT global) |

---

## 5. Luồng khởi động — `main.ts`

1. `NestFactory.create(AppModule, FastifyAdapter)` — tạo app
2. Lấy `ConfigService` → port, prefix, CORS origin
3. Đăng ký **helmet** (bảo mật header), **compression**, **cors**
4. `ValidationPipe` global — mọi DTO được validate
5. `setGlobalPrefix('api')` — mọi route thêm `/api`
6. `listen(port)` — mở cổng

---

## 6. `AppModule` — ghép toàn cục

```typescript
imports: [ConfigModule, PrismaModule, AuthModule, UserModule]
providers: [
  APP_FILTER   → HttpExceptionFilter    // format lỗi HTTP
  APP_INTERCEPTOR → TransformInterceptor // bọc { data, statusCode, timestamp }
  APP_GUARD    → JwtAuthGuard           // mặc định mọi route cần JWT
]
```

**Quan trọng:** Mọi route **mặc định bảo vệ JWT**, trừ khi gắn `@Public()` (signup, login).

Không nên `@UseGuards(JwtAuthGuard)` trên từng controller **nếu đã có APP_GUARD** — tránh lỗi DI trong `UserModule` (đã gặp: `JwtService` không có trong module con).

---

## 7. Cấu hình — `.env` và Config

### 7.1 File `.env`

| Biến | Mục đích |
|------|----------|
| `NODE_ENV` | development / production / test |
| `PORT` | Cổng server (3000) |
| `API_PREFIX` | Prefix route (`api`) |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL |
| `JWT_SECRET` | Ký và verify token |
| `JWT_EXPIRES_IN` | Thời hạn token (vd: `7d`) |
| `MAIL_*` | SMTP (module mail) |

**Định dạng `DATABASE_URL` đúng:**

```
postgresql://USER:PASSWORD@localhost:5432/TEN_DATABASE
```

Ví dụ user `postgres`, password rỗng:

```
postgresql://postgres:@localhost:5432/nestjs_feature_architecture
```

**Không** dùng kiểu JDBC: `postgresql://jdbc:postgres@...` — Prisma hiểu sai username.

### 7.2 `config.module.ts` + `app.config.ts`

- **Joi** kiểm tra biến khi app start (thiếu `DATABASE_URL` → crash sớm, dễ debug)
- `app.config.ts` dùng `registerAs('app', ...)` → đọc bằng `configService.get('app.port')`, `app.jwt.secret`

`ConfigModule` đặt `isGlobal: true` → mọi module dùng `ConfigService` không cần import lại.

---

## 8. Database — Prisma 7

### 8.1 `schema.prisma`

- **Model `User`**: id (uuid), tên, email unique, password optional, role, timestamps
- **Enum `Role`**: USER, ADMIN

### 8.2 Generator (đặc biệt Prisma 7)

```prisma
generator client {
  provider     = "prisma-client"
  output       = "../generated/prisma"
  moduleFormat = "cjs"   // Bắt buộc với Nest (CommonJS)
}
```

- Client **không** nằm trong `node_modules/@prisma/client` mặc định nữa
- Import: `from '../../../generated/prisma/client'`
- **`moduleFormat = "cjs"`**: tránh lỗi `exports is not defined in ES module scope` khi Nest build ra `dist/`

### 8.3 `PrismaService`

- Kế thừa `PrismaClient` đã generate
- Prisma 7 cần **driver adapter**: `@prisma/adapter-pg` + pool `pg`
- `onModuleInit` → `$connect()`
- `onModuleDestroy` → `$disconnect()`

### 8.4 Lệnh thường dùng

```bash
npx prisma generate      # Sinh client sau khi đổi schema
npx prisma migrate dev   # Tạo + chạy migration (dev)
npx prisma studio        # UI xem DB (tùy chọn)
```

`postinstall` trong `package.json` tự chạy `prisma generate` sau `npm install`.

---

## 9. Xác thực — Auth flow

### 9.1 Đăng ký (`POST /api/auth/signup`)

1. Route `@Public()` — guard bỏ qua
2. `SignupDto` validate email, password, tên
3. Kiểm tra email trùng → `ConflictException`
4. `bcrypt.hash(password, 10)` → lưu hash
5. `prisma.user.create`
6. `jwtService.sign({ email, sub: id, role })` → trả `access_token` + thông tin user

### 9.2 Đăng nhập (`POST /api/auth/login`)

1. `@Public()`
2. Tìm user theo email
3. Nếu không có password (nullable trong schema) → từ chối
4. `bcrypt.compare(plain, hash)`
5. Sinh JWT giống signup

### 9.3 JWT Guard (`JwtAuthGuard`)

1. Có `@Public()`? → cho qua
2. Đọc header `Authorization: Bearer <token>`
3. `jwtService.verifyAsync(token)` → gán `request.user = payload`
4. Sai token → `401 Unauthorized`

Payload thường có: `sub` (user id), `email`, `role`.

### 9.4 Profile (`GET /api/auth/profile`)

- Cần JWT (không `@Public()`)
- `@CurrentUser()` lấy `user` từ request → `user.sub` là id → gọi `getProfile`

### 9.5 `JwtModule` trong `AuthModule`

```typescript
JwtModule.registerAsync({
  global: true,  // JwtService dùng được mọi module
  ...
})
```

`global: true` quan trọng để `JwtAuthGuard` (APP_GUARD) resolve được `JwtService`.

### 9.6 `JwtStrategy` (Passport)

- Cách khác để validate JWT (dùng với `@UseGuards(AuthGuard('jwt'))`)
- Project hiện **chủ yếu dùng `JwtAuthGuard` custom**, strategy vẫn đăng ký để mở rộng sau (vd. load full user từ DB vào `request.user`)

### 9.7 TypeScript tip — `expiresIn`

JWT config dùng `StringValue` từ package `ms` (`'7d'`, `'1h'`) — không phải `string` bất kỳ. `ConfigService.getOrThrow(...) as StringValue`.

### 9.8 Phân quyền theo role (Authorization)

Sau khi JWT hợp lệ, một số route kiểm tra thêm **role** hoặc **quyền sở hữu**:

| Thành phần | File | Vai trò |
|------------|------|---------|
| `JwtPayload` | `core/common/types/jwt-payload.interface.ts` | Kiểu payload: `sub`, `email`, `role` |
| `@Roles(...)` | `core/common/decorators/roles.decorator.ts` | Metadata role được phép |
| `RolesGuard` | `core/common/guards/roles.guard.ts` | Chỉ cho qua nếu `user.role` khớp `@Roles()` → sai → `403 Forbidden` |
| `SelfOrAdminGuard` | `core/common/guards/self-or-admin.guard.ts` | Cho qua nếu `user.sub === :id` **hoặc** role ADMIN |

**Luồng guard trên route user:**

```
JwtAuthGuard (global) → đã đăng nhập?
    ↓
RolesGuard / SelfOrAdminGuard (route) → đủ quyền?
    ↓
Controller → Service
```

**Quy tắc nghiệp vụ:**

- **ADMIN**: xem danh sách (phân trang), xem chi tiết, xóa user, cập nhật bất kỳ user (kể cả đổi `role`)
- **USER**: chỉ `PATCH /api/users/:id` khi `:id` trùng `user.sub` (cập nhật profile của mình)
- USER **không** gọi được list / get-by-id / delete — dùng `GET /api/auth/profile` để xem profile
- ADMIN **không** xóa chính mình (`400 Bad Request`)
- USER gửi field `role` trong body → service **bỏ qua** (chỉ ADMIN mới áp dụng `role`)

Guard `RolesGuard` / `SelfOrAdminGuard` đăng ký trong `UserModule.providers` (cần DI `Reflector`).

---

## 10. Module User

Tất cả route **cần JWT** (global guard, không `@Public()`).

### 10.1 Bảng API

| Method | Route | Quyền | Mô tả |
|--------|-------|-------|--------|
| GET | `/api/users?page=&limit=` | ADMIN | Danh sách user **phân trang** |
| GET | `/api/users/:id` | ADMIN | Chi tiết một user |
| PATCH | `/api/users/:id` | Self hoặc ADMIN | Cập nhật user |
| DELETE | `/api/users/:id` | ADMIN | Xóa user |

### 10.2 Query phân trang — `QueryUsersDto`

| Param | Mặc định | Ràng buộc |
|-------|----------|-----------|
| `page` | `1` | số nguyên ≥ 1 |
| `limit` | `10` | số nguyên 1–100 |

Ví dụ: `GET /api/users?page=2&limit=20`

Response (bên trong `data` của `TransformInterceptor`):

```json
{
  "items": [
    {
      "id": "uuid",
      "firstName": "A",
      "lastName": "B",
      "email": "a@example.com",
      "role": "USER",
      "createdAt": "...",
      "updatedAt": "..."
    }
  ],
  "meta": {
    "total": 50,
    "page": 2,
    "limit": 20,
    "totalPages": 3
  }
}
```

### 10.3 Cập nhật — `UpdateUserDto`

| Field | USER (sửa mình) | ADMIN |
|-------|-----------------|-------|
| `firstName` | ✅ | ✅ |
| `lastName` | ✅ | ✅ |
| `role` | ❌ (bị bỏ qua) | ✅ |

### 10.4 Xóa user

- Chỉ ADMIN
- Trả về thông tin user đã xóa (không có `password`)
- Không cho xóa tài khoản đang đăng nhập

### 10.5 Tạo ADMIN đầu tiên

Signup mặc định tạo user `role = USER`. Để có ADMIN, cập nhật trực tiếp DB (Prisma Studio / SQL) hoặc thêm seed script sau này.

---

## 11. Response & lỗi

### 11.1 Thành công — `TransformInterceptor`

Mọi response OK được bọc:

```json
{
  "data": { ... },
  "statusCode": 200,
  "timestamp": "2026-05-30T..."
}
```

### 11.2 Lỗi — `HttpExceptionFilter`

```json
{
  "statusCode": 401,
  "timestamp": "...",
  "path": "/api/...",
  "message": "..."
}
```

Nest có sẵn exception: `UnauthorizedException`, `ForbiddenException`, `ConflictException`, `BadRequestException`, `NotFoundException`, ...

| HTTP | Exception | Khi nào (ví dụ user module) |
|------|-----------|------------------------------|
| 401 | `UnauthorizedException` | Thiếu / sai JWT |
| 403 | `ForbiddenException` | Đã login nhưng không đủ role / không phải chủ resource |
| 404 | `NotFoundException` | User `:id` không tồn tại |
| 400 | `BadRequestException` | Body không có field hợp lệ; admin tự xóa mình |

---

## 12. DTO và validation

**DTO** (Data Transfer Object) = class mô tả body request.

Ví dụ `LoginDto`:

```typescript
@IsEmail()
email: string;

@IsString()
@IsNotEmpty()
password: string;
```

`ValidationPipe` trong `main.ts`:

- `whitelist: true` — bỏ field không khai báo trong DTO
- `forbidNonWhitelisted: true` — gửi field thừa → lỗi 400
- `transform: true` — ép kiểu (string → number nếu cần)

Cần package: `class-validator`, `class-transformer`.

**Query DTO (phân trang)** — cần `@Type(() => Number)` để `ValidationPipe` ép query string thành number:

```typescript
@IsOptional()
@Type(() => Number)
@IsInt()
@Min(1)
page?: number = 1;
```

---

## 13. Mail module (`shared/mailer`)

- `@nestjs-modules/mailer` + **nodemailer** + template **Handlebars** (`.hbs`)
- Cấu hình SMTP từ `.env`
- Dùng cho welcome email, reset password (template đã có sẵn, tích hợp business tùy bạn)

---

## 14. Các lỗi đã gặp & cách hiểu

| Lỗi | Nguyên nhân | Hướng xử lý |
|-----|-------------|-------------|
| `Cannot find module '@nestjs/config'` | Chưa `npm install` | `npm i @nestjs/config` |
| `parseInt(process.env.PORT)` | `PORT` có thể `undefined` | `process.env.PORT ?? '3000'` |
| JWT `expiresIn` type | Cần `StringValue` / `getOrThrow` | Cast `as StringValue` |
| `user.password` null | Schema `password?` | Check `!user.password` trước `bcrypt.compare` |
| `@prisma/client did not initialize` | Import sai chỗ generate | Import từ `generated/prisma/client` |
| `exports is not defined` (ESM/CJS) | Prisma ESM + Nest CJS | `moduleFormat = "cjs"`, tsconfig `module: commonjs` |
| `JwtService` not in `UserModule` | Guard local trong module không có JWT | `JwtModule` `global: true`, dùng APP_GUARD, bỏ `@UseGuards(JwtAuthGuard)` thừa |
| `403 Forbidden` trên `/api/users` | Token USER, route cần ADMIN | Dùng token ADMIN hoặc route phù hợp (PATCH self) |
| P1010 DB access denied | `DATABASE_URL` sai user/password | Sửa chuỗi kết nối PostgreSQL |

---

## 15. API nhanh (test bằng curl / Postman)

**Signup (public):**

```http
POST http://localhost:3000/api/auth/signup
Content-Type: application/json

{
  "email": "test@example.com",
  "password": "secret123",
  "firstName": "A",
  "lastName": "B"
}
```

**Login (public):**

```http
POST http://localhost:3000/api/auth/login
Content-Type: application/json

{ "email": "test@example.com", "password": "secret123" }
```

**Profile (cần token — mọi role):**

```http
GET http://localhost:3000/api/auth/profile
Authorization: Bearer <access_token>
```

**Danh sách user phân trang (ADMIN):**

```http
GET http://localhost:3000/api/users?page=1&limit=10
Authorization: Bearer <admin_access_token>
```

**Cập nhật profile của chính mình (USER):**

```http
PATCH http://localhost:3000/api/users/<own_user_id>
Authorization: Bearer <user_access_token>
Content-Type: application/json

{ "firstName": "Updated" }
```

**Xóa user (ADMIN):**

```http
DELETE http://localhost:3000/api/users/<user_id>
Authorization: Bearer <admin_access_token>
```

---

## 16. Chạy project

```bash
# Cài dependency + generate Prisma client
npm install

# Chạy migration (cần PostgreSQL đang chạy, .env đúng)
npx prisma migrate dev

# Dev mode (tự reload khi sửa code)
npm run start:dev

# Build production
npm run build
npm run start:prod
```

---

## 17. TypeScript — tip cho người mới

- **`string | null`**: biến có thể null → phải kiểm tra trước khi dùng
- **`import type`**: chỉ import kiểu, mất khi compile JS
- **`async/await`**: service/controller hầu hết là async
- **`??`**: nullish coalescing — `a ?? b` dùng `b` nếu `a` là null/undefined
- **Path import**: sau build, code nằm trong `dist/` — import tương đối tới `generated/` vẫn trỏ đúng thư mục gốc project

---

## 18. Học thêm (thứ tự gợi ý)

1. [NestJS Overview](https://docs.nestjs.com/first-steps) — Module, Controller, Provider
2. [NestJS Guards & Pipes](https://docs.nestjs.com/guards)
3. [Prisma với Nest](https://docs.nestjs.com/recipes/prisma)
4. [JWT trong Nest](https://docs.nestjs.com/security/authentication)
5. [Prisma 7 upgrade guide](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7)

---

## 19. Sơ đồ tổng thể

```mermaid
flowchart TB
  Client[Client / Frontend]
  Main[main.ts - Fastify + Validation]
  JwtGuard[JwtAuthGuard - APP_GUARD]
  RoleGuard[RolesGuard / SelfOrAdminGuard]
  AuthC[AuthController]
  UserC[UserController]
  AuthS[AuthService]
  UserS[UserService]
  Prisma[PrismaService]
  DB[(PostgreSQL)]

  Client --> Main
  Main --> JwtGuard
  JwtGuard -->|@Public| AuthC
  JwtGuard -->|JWT OK| AuthC
  JwtGuard -->|JWT OK| RoleGuard
  RoleGuard --> UserC
  AuthC --> AuthS
  UserC --> UserS
  AuthS --> Prisma
  UserS --> Prisma
  Prisma --> DB
```

---

## 20. Ghi chú mở rộng sau này

- Bật **email verification** thật (hiện `emailVerified` set ngay khi signup)
- Dùng **refresh token** nếu session dài
- **Seed script** hoặc endpoint bootstrap để tạo ADMIN đầu tiên an toàn
- Tách **RefreshModule** / **MailModule** import vào `AppModule` khi dùng mail trong auth
- Policy-based authorization (CASL / custom `@CheckPolicies`) nếu quyền phức tạp hơn ADMIN/USER

---

*Tài liệu này mô tả trạng thái codebase tại thời điểm học NestJS feature architecture. Khi thêm module mới, cập nhật mục 3, 9.8, 10 và 19 cho đồng bộ.*
