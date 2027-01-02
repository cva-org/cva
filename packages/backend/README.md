# `@repo/backend`

Phần dùng chung của các dịch vụ NestJS. Package được build ra `dist/`, nên chạy `pnpm --filter @repo/backend build` sau khi sửa, hoặc để `pnpm dev` tự build lại.

| Import | Nội dung |
| --- | --- |
| `@repo/backend` | Cấu hình, exception, validation, logger, job, rate limit, xác thực giữa các dịch vụ |
| `@repo/backend/database` | Kết nối Postgres và đổi lỗi constraint thành exception |
| `@repo/backend/redis` | Kết nối Redis và nơi đếm rate limit |
| `@repo/backend/testing` | Database tạm cho test tích hợp. Chỉ import trong test |

## Cấu hình

| Export | Nội dung |
| --- | --- |
| `parseEnv()` | Đọc biến môi trường vào một class. Lỗi chỉ nêu tên biến và luật, không in giá trị |
| `IntEnv()`, `BooleanEnv()`, `OriginListEnv()`, `UrlEnv()` | Chuyển kiểu và kiểm tra |
| `ServicePrivateKeyEnv()`, `ServicePublicKeyEnv()` | Khóa Ed25519 dạng base64 |
| `NODE_ENVS`, `NodeEnv`, `SERVICE_NAMES`, `ServiceName` | Hằng dùng chung |

```ts
class Env {
  @IntEnv(1, 65535)
  PORT = 3000;

  @UrlEnv('redis', 'rediss')
  REDIS_URL!: string;
}

const env = parseEnv(Env, process.env);
```

## Exception

`AppException` là lớp gốc của mọi lỗi dự kiến. `COMMON_ERROR_HTTP_STATUS` ghi HTTP status của từng mã. Các lỗi chung có sẵn:

| Status | Exception |
| --- | --- |
| 400 | `BadRequestException`, `ValidationException` |
| 401, 403, 404 | `UnauthorizedException`, `ForbiddenException`, `ResourceNotFoundException` |
| 408, 409, 413 | `TimeoutException`, `ConflictException`, `PayloadTooLargeException` |
| 422, 429 | `UnprocessableEntityException`, `TooManyRequestsException` |
| 500, 501 | `InternalException`, `NotImplementedException` |
| 503, 504 | `ServiceUnavailableException`, `GatewayTimeoutException` |

```ts
throw new ConflictException({ message: 'Showtime overlaps another one' });
```

Module khai báo lỗi riêng:

```ts
export class SeatTakenException extends AppException {
  readonly code = 'SEAT.TAKEN';

  constructor() {
    super('Seat already taken');
  }
}
```

Các lỗi này không phải `HttpException` của Nest. App cần một exception filter để đổi chúng thành response.

## Validation

| Export | Nội dung |
| --- | --- |
| `RequestValidationPipe` | Pipe toàn cục. Dữ liệu sai ném `ValidationException` với đường dẫn như `seats.0.row` |
| `RejectUnknown()` | Báo lỗi khi có trường lạ. Mặc định trường lạ bị bỏ đi |
| `validateDto()`, `toDetails()` | Dùng cho dữ liệu ngoài controller |

```ts
@RejectUnknown()
class CreateRoomDto {
  @IsString()
  name!: string;
}

const room = await validateDto(CreateRoomDto, payload);
```

## Logger

| Export | Nội dung |
| --- | --- |
| `createLogger()`, `LOG_LEVELS`, `LogLevel` | Logger pino. Khi `NODE_ENV` là `test` thì không ghi gì |
| `createHttpLogger()` | Middleware ghi log request và gắn `x-request-id` |
| `AppLogger`, `LoggerModule` | Logger inject được trong Nest |

```ts
LoggerModule.forRootAsync({
  inject: [AppConfig],
  create: (config: AppConfig) => new AppLogger(createLogger(config.env, 'api')),
});

this.logger.warn({ orderId }, 'late payment');
this.logger.error('payment failed', err);
```

Log request bỏ phần query của URL và header `referer`, vì có thể chứa token. Các trường mật khẩu, OTP, token và số tài khoản bị che ở tối đa hai cấp lồng nhau. Tên trường khác hoặc lồng sâu hơn thì không được che, vì vậy vẫn không đưa dữ liệu nhạy cảm vào log.

## Job định kỳ

```ts
this.jobs.register({
  name: 'expire-orders',
  intervalMs: 30_000,
  run: () => this.orders.expireOverdue(),
});
```

`IntervalJobs` bỏ qua lượt mới khi lượt trước chưa xong, và chờ job dừng hẳn lúc tắt dịch vụ. Hai job trùng tên thì báo lỗi. Mỗi instance của dịch vụ đều chạy job, nên job phải chịu được việc chạy đồng thời.

## Rate limit

| Export | Nội dung |
| --- | --- |
| `RateLimit()` | Khai báo giới hạn cho route |
| `RateLimitGuard` | Đăng ký một lần bằng `APP_GUARD` |
| `RATE_LIMIT_STORE` | Nơi đếm. Không có thì đếm trong bộ nhớ của từng instance |
| `createRateLimit()`, `clientIpKey()` | Dùng ngoài guard, hoặc tự tạo khóa đếm |

```ts
@Post('login')
@RateLimit({ name: 'login', limit: 10, windowMs: 60_000 })
login(@Body() body: LoginDto) {}
```

Mặc định đếm theo IP. Mỗi giới hạn phải có `name` riêng, vì route trùng `name` dùng chung bộ đếm và luật khai báo trước. Khi Redis lỗi, request vẫn được cho qua và có cảnh báo trong log.

## Database

| Export | Nội dung |
| --- | --- |
| `createPool()`, `DatabaseOptions` | Pool của `pg`, đặt sẵn schema và thời gian chờ câu lệnh (mặc định 5 giây) |
| `fromConstraint()`, `ConstraintErrors` | Đổi lỗi vi phạm constraint thành exception của module |
| `databaseError()`, `DatabaseError`, `SQL_STATE`, `SqlState` | Đọc mã lỗi và tên constraint từ lỗi của Prisma hoặc `pg` |

```ts
const pool = createPool({
  url: env.DATABASE_URL,
  schema: 'api',
  onError: (err) => logger.warn({ err }, 'database connection lost'),
});

const ERRORS: ConstraintErrors<'CINEMA.SLUG_TAKEN'> = {
  [SQL_STATE.uniqueViolation]: {
    cinemas_slug_key: ['CINEMA.SLUG_TAKEN', 'Slug already taken', 'slug'],
  },
};

try {
  await createCinema(input);
} catch (err) {
  throw fromConstraint(err, ERRORS, CinemaException) ?? err;
}
```

Constraint không có trong bảng thì `fromConstraint()` trả `undefined`, khi đó ném lại lỗi gốc. Mất một kết nối đang rảnh thì pool gọi `onError` và tự mở kết nối mới.

## Redis

| Export | Nội dung |
| --- | --- |
| `RedisModule` | Module toàn cục, cung cấp `REDIS` và `RATE_LIMIT_STORE`, tự ngắt kết nối lúc tắt. Cần `LoggerModule` |
| `createRedis()`, `connectRedis()`, `redisRateLimitStore()`, `RedisClient` | Dùng khi không có Nest |

```ts
RedisModule.forRootAsync({
  service: 'api',
  inject: [AppConfig],
  url: (config: AppConfig) => config.env.REDIS_URL,
});
```

Khi khởi động mà không kết nối được trong 10 giây (đổi bằng `connectTimeoutMs`) thì app báo lỗi và dừng. Mất kết nối khi đang chạy thì client tự kết nối lại.

## Xác thực giữa các dịch vụ

Bên gọi ký token Ed25519 bằng khóa bí mật, bên nhận kiểm tra bằng khóa công khai. Token sống 60 giây, chỉ dùng cho một dịch vụ (`audience`) và một việc (`scope`). Tạo cặp khóa bằng `pnpm keys:service`. Lệnh in khóa bí mật ra màn hình, không chạy trong CI.

| Export | Nội dung |
| --- | --- |
| `createServiceClient()` | Hàm gọi dịch vụ khác, tự ký token cho mỗi lần gọi |
| `createServiceTokenSigner()`, `verifyServiceToken()` | Ký và kiểm tra token |
| `importServicePrivateKey()`, `importServicePublicKey()` | Đọc khóa base64 |
| `ServiceTokenGuard`, `ServiceScope()`, `SERVICE_TOKEN_OPTIONS` | Bảo vệ route nội bộ |
| `SERVICE_SCOPES` | Danh sách việc được phép gọi. Endpoint nội bộ mới thêm scope vào đây |
| `readBearerToken()` | Lấy JWT từ header `Authorization` |

Bên gọi:

```ts
const call = createServiceClient({
  audience: 'notification',
  baseUrl: 'http://notification:3002/api/v1',
  signToken: createServiceTokenSigner('api', importServicePrivateKey(env.SERVICE_PRIVATE_KEY)),
});

const email = await call(QueuedEmailDto, {
  method: 'POST',
  path: '/internal/emails',
  scope: 'emails:send',
  body: { to, template },
  requestId,
});
```

Lệnh không trả dữ liệu thì truyền `null` thay cho DTO. Khi đó response 204 hoặc `data: null` là thành công:

```ts
await call(null, { method: 'DELETE', path: '/internal/emails/1', scope: 'emails:send' });
```

Bên nhận:

```ts
@Controller('internal/emails')
@UseGuards(ServiceTokenGuard)
export class EmailsController {
  @Post()
  @ServiceScope('emails:send')
  send(@Body() body: SendEmailDto) {}
}

// Trong module:
const serviceTokenOptions = {
  provide: SERVICE_TOKEN_OPTIONS,
  useValue: { audience: 'notification', trustedKeys: { api: apiPublicKey } },
};
```

Route có guard mà thiếu `@ServiceScope()` luôn bị từ chối.

| Trường hợp | Client ném |
| --- | --- |
| Dịch vụ trả response lỗi | `ServiceCallException`, xem `status` và `body.code` |
| Quá `timeoutMs` (mặc định 5 giây) | `GatewayTimeoutException` |
| Không kết nối được, chuyển hướng hoặc response sai dạng, gồm cả `data` là danh sách | `ServiceUnavailableException` |

Client không tự gửi lại. Khi hết thời gian chờ, dịch vụ kia có thể đã làm xong việc, nên lệnh gửi lại phải idempotent.

## Test

### Test với database

```ts
const database = useTestDatabase('api');

it('starts empty', async () => {
  const { rows } = await database.pool.query('SELECT * FROM cinemas');
  expect(rows).toEqual([]);
});
```

| Export | Nội dung |
| --- | --- |
| `useTestDatabase()` | Một database đã migrate cho mỗi file test. `pool` dùng quyền của dịch vụ, `urlFor(role)` kết nối bằng quyền khác |
| `runPrisma()` | Chạy Prisma CLI của `packages/database` |

Cần `TEST_DATABASE_URL`. Chưa đặt thì test báo lỗi chứ không tự bỏ qua.

### Chạy test của package

`pnpm --filter @repo/backend test` không cần hạ tầng. Test tích hợp cần Redis, trỏ `TEST_REDIS_URL` tới một Redis dành riêng cho test rồi chạy `pnpm --filter @repo/backend test:int`.
