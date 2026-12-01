import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyPassword, createToken, hashPassword } from "@/lib/auth";
import { successResponse, errorResponse } from "@/lib/api";

// POST /api/auth/login - User login
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, password } = body;

    if (!email || !password) {
      return NextResponse.json(
        errorResponse("Email and password required"),
        { status: 400 }
      );
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const normalizedPassword = String(password).trim();

    let user: {
      id: string;
      email: string;
      password: string;
      name: string | null;
      role: string;
    } | null = null;

    try {
      user = await prisma.user.findUnique({
        where: { email: normalizedEmail },
      });
    } catch {
      return NextResponse.json(
        errorResponse("Database unavailable. Please try again later."),
        { status: 503 }
      );
    }


    if (!user) {
      return NextResponse.json(
        errorResponse("Invalid credentials"),
        { status: 401 }
      );
    }

    // Verify password
    const isValid = await verifyPassword(normalizedPassword, user.password);

    if (!isValid) {
      return NextResponse.json(
        errorResponse("Invalid credentials"),
        { status: 401 }
      );
    }

    // Create token
    const token = await createToken(user.id);
    prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } }).catch(() => {});

    const response = NextResponse.json(
      successResponse({
        token,
        user: { id: user.id, email: user.email, name: user.name, role: user.role },
      }),
      { status: 200 }
    );
    // Same token as a cookie, so proxy.ts can recognize the owner on page
    // loads and on plain fetch() calls that don't add the Bearer header.
    response.cookies.set("owner_token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return response;
  } catch (error) {
    return NextResponse.json(
      errorResponse("Login failed"),
      { status: 500 }
    );
  }
}