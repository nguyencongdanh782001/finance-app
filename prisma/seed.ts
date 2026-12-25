import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/app/generated/prisma/client.ts";
import { hashValue } from "../src/lib/auth/crypto.ts";

const databaseUrl = process.env.DEV_DATABASE_URL || process.env.DATABASE_URL;

if (
  process.env.VERCEL_ENV === "production" ||
  process.env.NODE_ENV === "production"
) {
  throw new Error(
    "Seed is disabled in production. Use a development database.",
  );
}

if (!databaseUrl) {
  throw new Error(
    "Missing DEV_DATABASE_URL or DATABASE_URL. Set one of them before running npm run seed.",
  );
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});

const now = new Date();
const daysAgo = (days: number) =>
  new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

const seedUsers = async () => {
  const passwordHash = await hashValue("Demo@123456");

  const superAdmin = await prisma.user.upsert({
    where: { email: "superadmin@example.com" },
    update: {
      displayName: "Super Admin Demo",
      passwordHash,
      authProvider: "WEB",
      role: "SUPER_ADMIN",
      status: "ACTIVE",
    },
    create: {
      email: "superadmin@example.com",
      phone: "0900000001",
      displayName: "Super Admin Demo",
      firstName: "Super",
      lastName: "Admin",
      passwordHash,
      authProvider: "WEB",
      role: "SUPER_ADMIN",
      status: "ACTIVE",
      emailVerifiedAt: now,
      phoneVerifiedAt: now,
    },
  });

  const admin = await prisma.user.upsert({
    where: { email: "admin@example.com" },
    update: {
      displayName: "Admin Demo",
      passwordHash,
      authProvider: "WEB",
      role: "ADMIN",
      status: "ACTIVE",
    },
    create: {
      email: "admin@example.com",
      phone: "0900000002",
      displayName: "Admin Demo",
      firstName: "Admin",
      lastName: "Demo",
      passwordHash,
      authProvider: "WEB",
      role: "ADMIN",
      status: "ACTIVE",
      emailVerifiedAt: now,
      phoneVerifiedAt: now,
    },
  });

  const customer = await prisma.user.upsert({
    where: { email: "customer@example.com" },
    update: {
      displayName: "Khách hàng Demo",
      passwordHash,
      authProvider: "WEB",
      role: "CUSTOMER",
      status: "ACTIVE",
    },
    create: {
      email: "customer@example.com",
      phone: "0900000003",
      displayName: "Khách hàng Demo",
      firstName: "Khách hàng",
      lastName: "Demo",
      passwordHash,
      authProvider: "WEB",
      role: "CUSTOMER",
      status: "ACTIVE",
      emailVerifiedAt: now,
      phoneVerifiedAt: now,
    },
  });

  return { superAdmin, admin, customer };
};

const seedMemberships = async (customerId: number) => {
  const bronze = await prisma.membership.upsert({
    where: { code: "BRONZE" },
    update: {
      name: "Hạng Đồng",
      level: 1,
      color: "#A56A43",
      discountRate: "0",
      minSpendAmount: "0",
      isActive: true,
    },
    create: {
      code: "BRONZE",
      name: "Hạng Đồng",
      level: 1,
      color: "#A56A43",
      discountRate: "0",
      minSpendAmount: "0",
      isActive: true,
    },
  });

  const silver = await prisma.membership.upsert({
    where: { code: "SILVER" },
    update: {
      name: "Hạng Bạc",
      level: 2,
      color: "#64748B",
      discountRate: "5",
      minSpendAmount: "3000000",
      isActive: true,
    },
    create: {
      code: "SILVER",
      name: "Hạng Bạc",
      level: 2,
      color: "#64748B",
      discountRate: "5",
      minSpendAmount: "3000000",
      isActive: true,
    },
  });

  const gold = await prisma.membership.upsert({
    where: { code: "GOLD" },
    update: {
      name: "Hạng Vàng",
      level: 3,
      color: "#C48A16",
      discountRate: "10",
      minSpendAmount: "8000000",
      isActive: true,
    },
    create: {
      code: "GOLD",
      name: "Hạng Vàng",
      level: 3,
      color: "#C48A16",
      discountRate: "10",
      minSpendAmount: "8000000",
      isActive: true,
    },
  });

  await prisma.user.update({
    where: { id: customerId },
    data: { membershipId: silver.id, rewardPoints: 1250 },
  });

  return { bronze, silver, gold };
};

const seedCatalog = async () => {
  const categories = await Promise.all(
    (
      [
        ["Áo", "ao", "#FCE7F3", "shirt", "UPPER_BODY"],
        ["Váy", "vay", "#FDE68A", "dress", "DRESSES"],
        ["Quần", "quan", "#DBEAFE", "pants", "LOWER_BODY"],
        ["Phụ kiện", "phu-kien", "#EDE9FE", "sparkles", "ACCESSORIES"],
      ] as const
    ).map(([name, slug, color, icon, tryOnCategory], position) =>
      prisma.category.upsert({
        where: { slug },
        update: { name, color, icon, position, isActive: true, tryOnCategory },
        create: {
          name,
          slug,
          color,
          icon,
          position,
          isActive: true,
          tryOnCategory,
          description: `Danh mục ${name.toLowerCase()} mẫu để kiểm thử cửa hàng.`,
        },
      }),
    ),
  );

  const brands = await Promise.all(
    [
      ["Luna Studio", "luna-studio"],
      ["Mây Boutique", "may-boutique"],
    ].map(([name, slug], sortOrder) =>
      prisma.brand.upsert({
        where: { slug },
        update: { name, isActive: true, sortOrder },
        create: {
          name,
          slug,
          description: `Thương hiệu mẫu ${name} dành cho dữ liệu demo.`,
          isActive: true,
          sortOrder,
        },
      }),
    ),
  );

  const productSeeds = [
    {
      slug: "ao-so-mi-lua-hong-phay",
      title: "Áo sơ mi lụa hồng phấn",
      category: categories[0],
      brand: brands[0],
      importPrice: "180000",
      sellPrice: "399000",
      quantity: 24,
      gender: "WOMEN" as const,
      image:
        "https://images.unsplash.com/photo-1596755389378-c31d21fd1273?w=900",
      description:
        "Áo sơ mi lụa mềm, phom thanh lịch cho ngày đi làm và dạo phố.",
      isFeatured: true,
    },
    {
      slug: "vay-midi-hoa-nhe-nhang",
      title: "Váy midi hoa nhẹ nhàng",
      category: categories[1],
      brand: brands[1],
      importPrice: "260000",
      sellPrice: "599000",
      quantity: 16,
      gender: "WOMEN" as const,
      image:
        "https://images.unsplash.com/photo-1572804013309-59a88b7e92f1?w=900",
      description: "Thiết kế midi nữ tính với họa tiết hoa pastel dễ phối đồ.",
      isFeatured: true,
    },
    {
      slug: "quan-jean-ong-rong-xanh-nhat",
      title: "Quần jean ống rộng xanh nhạt",
      category: categories[2],
      brand: brands[0],
      importPrice: "240000",
      sellPrice: "499000",
      quantity: 31,
      gender: "UNISEX" as const,
      image: "https://images.unsplash.com/photo-1542272604-787c3835535d?w=900",
      description:
        "Quần jean ống rộng thoải mái, phù hợp phong cách thường ngày.",
      isFeatured: false,
    },
    {
      slug: "tui-vai-canvas-toi-gian",
      title: "Túi vải canvas tối giản",
      category: categories[3],
      brand: brands[1],
      importPrice: "90000",
      sellPrice: "199000",
      quantity: 45,
      gender: "UNISEX" as const,
      image: "https://images.unsplash.com/photo-1544816155-12df9643f363?w=900",
      description: "Túi canvas bền nhẹ, đủ rộng cho những vật dụng hằng ngày.",
      isFeatured: true,
    },
  ];

  const products = [];
  for (const [index, item] of productSeeds.entries()) {
    const product = await prisma.product.upsert({
      where: { slug: item.slug },
      update: {
        title: item.title,
        categoryId: item.category.id,
        brandId: item.brand.id,
        brand: item.brand.name,
        importPrice: item.importPrice,
        sellPrice: item.sellPrice,
        quantity: item.quantity,
        description: item.description,
        imageUrl: item.image,
        imagePublicId: `seed/${item.slug}`,
        gender: item.gender,
        status: "PUBLIC",
        productStatus: "ACTIVE",
        visibility: "PUBLIC",
        isPublished: true,
        isFeatured: item.isFeatured,
        publishedAt: daysAgo(30 - index * 3),
        viewCount: 120 + index * 87,
        soldCount: 8 + index * 4,
        organicFavoriteCount: 12 + index * 5,
      },
      create: {
        title: item.title,
        slug: item.slug,
        categoryId: item.category.id,
        brandId: item.brand.id,
        brand: item.brand.name,
        importPrice: item.importPrice,
        sellPrice: item.sellPrice,
        quantity: item.quantity,
        description: item.description,
        imageUrl: item.image,
        imagePublicId: `seed/${item.slug}`,
        gender: item.gender,
        status: "PUBLIC",
        productStatus: "ACTIVE",
        visibility: "PUBLIC",
        isPublished: true,
        isFeatured: item.isFeatured,
        publishedAt: daysAgo(30 - index * 3),
        viewCount: 120 + index * 87,
        soldCount: 8 + index * 4,
        organicFavoriteCount: 12 + index * 5,
      },
    });

    await prisma.productImage.upsert({
      where: { id: -(index + 1) },
      update: {
        url: item.image,
        publicId: `seed/${item.slug}`,
        altText: item.title,
        position: 0,
        isPrimary: true,
      },
      create: {
        productId: product.id,
        url: item.image,
        publicId: `seed/${item.slug}`,
        altText: item.title,
        position: 0,
        isPrimary: true,
      },
    });

    products.push(product);
  }

  return { categories, products };
};

const seedCustomerData = async (
  customerId: number,
  products: Array<{
    id: number;
    title: string;
    sellPrice: unknown;
    importPrice: unknown;
    imageUrl: string;
  }>,
) => {
  const address = await prisma.userAddress.findFirst({
    where: { userId: customerId, line1: "123 Đường Demo" },
  });
  const customerAddress =
    address ||
    (await prisma.userAddress.create({
      data: {
        userId: customerId,
        type: "BOTH",
        fullName: "Khách hàng Demo",
        phone: "0900000003",
        line1: "123 Đường Demo",
        ward: "Phường Bến Nghé",
        district: "Quận 1",
        city: "Hồ Chí Minh",
        province: "Hồ Chí Minh",
        country: "VN",
        isDefaultShipping: true,
        isDefaultBilling: true,
      },
    }));

  const cart = await prisma.cart.upsert({
    where: { id: -100 },
    update: { userId: customerId, status: "ACTIVE" },
    create: { id: -100, userId: customerId, status: "ACTIVE" },
  });
  await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
  await prisma.cartItem.create({
    data: { cartId: cart.id, productId: products[1].id, quantity: 1 },
  });

  const wishlist = await prisma.wishlist.upsert({
    where: { id: -100 },
    update: { userId: customerId, name: "Default", isDefault: true },
    create: { id: -100, userId: customerId, name: "Default", isDefault: true },
  });
  await prisma.wishlistItem.upsert({
    where: {
      wishlistId_productId: {
        wishlistId: wishlist.id,
        productId: products[0].id,
      },
    },
    update: { userId: customerId },
    create: {
      wishlistId: wishlist.id,
      userId: customerId,
      productId: products[0].id,
    },
  });

  const subtotal = 399000 + 599000;
  const shippingFee = 30000;
  const totalAmount = subtotal + shippingFee;
  const order = await prisma.order.upsert({
    where: { orderNumber: "DEMO-ORDER-0001" },
    update: {
      userId: customerId,
      shippingAddressId: customerAddress.id,
      billingAddressId: customerAddress.id,
      status: "DELIVERED",
      source: "ONLINE",
      subtotal,
      shippingFee,
      totalCost: 440000,
      profit: subtotal + shippingFee - 440000,
      totalAmount,
      paidAmount: totalAmount,
      remainingAmount: 0,
      paymentMethod: "COD",
      paymentStatus: "PAID",
      isPaid: true,
      paidAt: daysAgo(5),
      receiverName: customerAddress.fullName,
      receiverPhone: customerAddress.phone,
      receiverAddress: customerAddress.line1,
      receiverWard: customerAddress.ward,
      receiverDistrict: customerAddress.district,
      receiverProvince: customerAddress.province,
      placedAt: daysAgo(8),
      deliveredAt: daysAgo(5),
      completedAt: daysAgo(4),
    },
    create: {
      orderNumber: "DEMO-ORDER-0001",
      userId: customerId,
      shippingAddressId: customerAddress.id,
      billingAddressId: customerAddress.id,
      status: "DELIVERED",
      source: "ONLINE",
      subtotal,
      shippingFee,
      totalCost: 440000,
      profit: subtotal + shippingFee - 440000,
      totalAmount,
      paidAmount: totalAmount,
      remainingAmount: 0,
      paymentMethod: "COD",
      paymentStatus: "PAID",
      isPaid: true,
      paidAt: daysAgo(5),
      receiverName: customerAddress.fullName,
      receiverPhone: customerAddress.phone,
      receiverAddress: customerAddress.line1,
      receiverWard: customerAddress.ward,
      receiverDistrict: customerAddress.district,
      receiverProvince: customerAddress.province,
      placedAt: daysAgo(8),
      deliveredAt: daysAgo(5),
      completedAt: daysAgo(4),
    },
  });

  await prisma.orderItem.deleteMany({ where: { orderId: order.id } });
  await prisma.orderItem.createMany({
    data: [
      {
        orderId: order.id,
        productId: products[0].id,
        productTitle: products[0].title,
        productImageUrl: products[0].imageUrl,
        quantity: 1,
        originalUnitPrice: products[0].sellPrice as never,
        unitPrice: products[0].sellPrice as never,
        unitCost: products[0].importPrice as never,
        totalPrice: products[0].sellPrice as never,
        lineSubtotal: products[0].sellPrice as never,
        lineCost: products[0].importPrice as never,
        lineProfit: "219000",
      },
      {
        orderId: order.id,
        productId: products[1].id,
        productTitle: products[1].title,
        productImageUrl: products[1].imageUrl,
        quantity: 1,
        originalUnitPrice: products[1].sellPrice as never,
        unitPrice: products[1].sellPrice as never,
        unitCost: products[1].importPrice as never,
        totalPrice: products[1].sellPrice as never,
        lineSubtotal: products[1].sellPrice as never,
        lineCost: products[1].importPrice as never,
        lineProfit: "339000",
      },
    ],
  });

  await prisma.orderStatusHistory.deleteMany({ where: { orderId: order.id } });
  await prisma.orderStatusHistory.createMany({
    data: [
      { orderId: order.id, currentStatus: "PENDING", createdAt: daysAgo(8) },
      { orderId: order.id, currentStatus: "CONFIRMED", createdAt: daysAgo(7) },
      { orderId: order.id, currentStatus: "SHIPPING", createdAt: daysAgo(6) },
      { orderId: order.id, currentStatus: "DELIVERED", createdAt: daysAgo(5) },
    ],
  });

  await prisma.shipping.upsert({
    where: { id: -100 },
    update: {
      orderId: order.id,
      status: "DELIVERED",
      carrier: "Giao hàng mẫu",
      trackingNumber: "DEMO-TRACKING-0001",
      shippingDistanceKm: "4.5",
      shippingFee,
      estimatedMinutes: 35,
      deliveredAt: daysAgo(5),
    },
    create: {
      id: -100,
      orderId: order.id,
      status: "DELIVERED",
      carrier: "Giao hàng mẫu",
      trackingNumber: "DEMO-TRACKING-0001",
      shippingDistanceKm: "4.5",
      shippingFee,
      estimatedMinutes: 35,
      deliveredAt: daysAgo(5),
    },
  });

  await prisma.review.upsert({
    where: {
      userId_productId: { userId: customerId, productId: products[0].id },
    },
    update: {
      rating: 5,
      title: "Sản phẩm đẹp",
      comment: "Áo đúng mô tả, chất liệu mềm và giao hàng nhanh.",
      isApproved: true,
    },
    create: {
      userId: customerId,
      productId: products[0].id,
      rating: 5,
      title: "Sản phẩm đẹp",
      comment: "Áo đúng mô tả, chất liệu mềm và giao hàng nhanh.",
      isApproved: true,
      createdAt: daysAgo(4),
    },
  });

  return order;
};

const seedStorefront = async (
  adminId: number,
  products: Array<{ id: number }>,
) => {
  await prisma.storeSetting.upsert({
    where: { id: 1 },
    update: {
      storeName: "Quỳnh Nhi Store - Demo",
      phone: "0900000000",
      email: "hello@example.com",
      address: "123 Đường Demo, Quận 1, Hồ Chí Minh",
      onlinePaymentEnabled: true,
    },
    create: {
      id: 1,
      storeName: "Quỳnh Nhi Store - Demo",
      phone: "0900000000",
      email: "hello@example.com",
      address: "123 Đường Demo, Quận 1, Hồ Chí Minh",
      onlinePaymentEnabled: true,
    },
  });

  await prisma.shippingConfiguration.upsert({
    where: { id: 1 },
    update: {
      enabled: true,
      shopName: "Quỳnh Nhi Store",
      formattedAddress: "123 Đường Demo, Quận 1, Hồ Chí Minh",
      streetAddress: "123 Đường Demo",
      district: "Quận 1",
      province: "Hồ Chí Minh",
      baseFee: 15000,
      pricePerKm: 5000,
      fallbackShippingFee: 30000,
    },
    create: {
      id: 1,
      enabled: true,
      shopName: "Quỳnh Nhi Store",
      formattedAddress: "123 Đường Demo, Quận 1, Hồ Chí Minh",
      streetAddress: "123 Đường Demo",
      district: "Quận 1",
      province: "Hồ Chí Minh",
      baseFee: 15000,
      pricePerKm: 5000,
      fallbackShippingFee: 30000,
    },
  });

  await prisma.coupon.upsert({
    where: { code: "WELCOME10" },
    update: {
      normalizedCode: "WELCOME10",
      name: "Giảm 10% cho khách mới",
      type: "PERCENTAGE",
      value: "10",
      minOrderAmount: "300000",
      maxDiscountAmount: "100000",
      usageLimit: 100,
      usageLimitPerUser: 1,
      isActive: true,
      startsAt: daysAgo(1),
      endsAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
    },
    create: {
      code: "WELCOME10",
      normalizedCode: "WELCOME10",
      publicToken: "seed-welcome10-token",
      name: "Giảm 10% cho khách mới",
      description: "Mã giảm giá mẫu để kiểm thử checkout.",
      type: "PERCENTAGE",
      value: "10",
      minOrderAmount: "300000",
      maxDiscountAmount: "100000",
      usageLimit: 100,
      usageLimitPerUser: 1,
      isActive: true,
      startsAt: daysAgo(1),
      endsAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
    },
  });

  await prisma.homepageBanner.upsert({
    where: { id: -100 },
    update: {
      internalName: "Banner demo mùa mới",
      title: "Nhẹ nhàng cho ngày mới",
      subtitle: "Bộ sưu tập xuân hè",
      imageUrl:
        "https://images.unsplash.com/photo-1483985988355-763728e1935b?w=1600",
      imagePublicId: "seed/homepage-banner",
      imageAlt: "Bộ sưu tập thời trang demo",
      primaryCtaLabel: "Xem sản phẩm",
      primaryCtaUrl: "/products",
      placement: "HERO",
      position: 0,
      isActive: true,
      createdById: adminId,
      updatedById: adminId,
    },
    create: {
      id: -100,
      internalName: "Banner demo mùa mới",
      title: "Nhẹ nhàng cho ngày mới",
      subtitle: "Bộ sưu tập xuân hè",
      imageUrl:
        "https://images.unsplash.com/photo-1483985988355-763728e1935b?w=1600",
      imagePublicId: "seed/homepage-banner",
      imageAlt: "Bộ sưu tập thời trang demo",
      primaryCtaLabel: "Xem sản phẩm",
      primaryCtaUrl: "/products",
      placement: "HERO",
      position: 0,
      isActive: true,
      createdById: adminId,
      updatedById: adminId,
    },
  });

  for (const [position, product] of products.entries()) {
    await prisma.homepageFeaturedProduct.upsert({
      where: { productId: product.id },
      update: { position, isActive: position < 3 },
      create: { productId: product.id, position, isActive: position < 3 },
    });
  }

  await prisma.homepageSection.upsert({
    where: { id: -100 },
    update: {
      title: "Sản phẩm nổi bật",
      subtitle: "Những lựa chọn được yêu thích trong tuần",
      type: "FEATURED_PRODUCTS",
      position: 0,
      isActive: true,
      config: { columns: 4 },
    },
    create: {
      id: -100,
      title: "Sản phẩm nổi bật",
      subtitle: "Những lựa chọn được yêu thích trong tuần",
      type: "FEATURED_PRODUCTS",
      position: 0,
      isActive: true,
      config: { columns: 4 },
    },
  });
  const section = await prisma.homepageSection.findUniqueOrThrow({
    where: { id: -100 },
  });
  await prisma.homepageSectionProduct.deleteMany({
    where: { sectionId: section.id },
  });
  await prisma.homepageSectionProduct.createMany({
    data: products.map((product, position) => ({
      sectionId: section.id,
      productId: product.id,
      position,
    })),
  });

  await prisma.storePolicy.upsert({
    where: { slug: "chinh-sach-doi-tra-demo" },
    update: {
      type: "RETURN_REFUND",
      title: "Chính sách đổi trả",
      summary: "Hỗ trợ đổi sản phẩm trong vòng 7 ngày.",
      content: {
        blocks: [
          { type: "paragraph", text: "Đây là nội dung chính sách mẫu." },
        ],
      },
      status: "PUBLISHED",
      publishedAt: daysAgo(10),
      createdById: adminId,
      updatedById: adminId,
    },
    create: {
      type: "RETURN_REFUND",
      title: "Chính sách đổi trả",
      slug: "chinh-sach-doi-tra-demo",
      summary: "Hỗ trợ đổi sản phẩm trong vòng 7 ngày.",
      content: {
        blocks: [
          { type: "paragraph", text: "Đây là nội dung chính sách mẫu." },
        ],
      },
      status: "PUBLISHED",
      publishedAt: daysAgo(10),
      createdById: adminId,
      updatedById: adminId,
    },
  });
};

const seedFinance = async (
  products: Array<{ id: number; importPrice: unknown }>,
) => {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const monthlyFinance = await prisma.monthlyFinance.upsert({
    where: { year_month: { year, month } },
    update: {
      totalDailyProfit: "560000",
      totalExpense: "120000",
      profit: "440000",
    },
    create: {
      year,
      month,
      totalDailyProfit: "560000",
      totalExpense: "120000",
      profit: "440000",
    },
  });
  const dailyFinance = await prisma.dailyFinance.upsert({
    where: { date: new Date(new Date(now).setHours(0, 0, 0, 0)) },
    update: {
      monthlyFinanceId: monthlyFinance.id,
      revenueCash: "0",
      revenueBank: "998000",
      totalProfit: "560000",
      note: "Dữ liệu tài chính mẫu",
    },
    create: {
      date: new Date(new Date(now).setHours(0, 0, 0, 0)),
      monthlyFinanceId: monthlyFinance.id,
      revenueCash: "0",
      revenueBank: "998000",
      totalProfit: "560000",
      note: "Dữ liệu tài chính mẫu",
    },
  });

  for (const [index, product] of products.slice(0, 2).entries()) {
    await prisma.dailySoldProduct.upsert({
      where: {
        dailyFinanceId_productId: {
          dailyFinanceId: dailyFinance.id,
          productId: product.id,
        },
      },
      update: {
        importPrice: product.importPrice as never,
        sales: { quantity: index + 1, revenue: (index + 1) * 399000 },
      },
      create: {
        dailyFinanceId: dailyFinance.id,
        productId: product.id,
        importPrice: product.importPrice as never,
        sales: { quantity: index + 1, revenue: (index + 1) * 399000 },
      },
    });
  }
};

async function main() {
  const { superAdmin, admin, customer } = await seedUsers();
  await seedMemberships(customer.id);
  const { products } = await seedCatalog();
  await seedCustomerData(customer.id, products);
  await seedStorefront(admin.id, products);
  await seedFinance(products);

  console.log("Seed completed successfully.");
  console.log("Demo accounts (all use password: Demo@123456):");
  console.log("- superadmin@example.com (SUPER_ADMIN)");
  console.log("- admin@example.com (ADMIN)");
  console.log("- customer@example.com (CUSTOMER)");
  console.log(`Seeded users: ${superAdmin.id}, ${admin.id}, ${customer.id}`);
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
