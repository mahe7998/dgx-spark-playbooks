//
// SPDX-FileCopyrightText: Copyright (c) 1993-2025 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
//
import { NextResponse } from 'next/server';
import { getLlmsServerMachines } from '@/lib/llms-server';

export const dynamic = 'force-dynamic';

/**
 * Fetch available models from vLLM / llms_server
 * GET /api/vllm/models
 *
 * Each model carries the machine that serves it and that machine's base URL,
 * so the UI can send requests to models on other llms_server machines.
 */
export async function GET() {
  try {
    const machines = await getLlmsServerMachines();
    const models = machines.flatMap((machine) =>
      machine.models.map((model) => ({
        id: model.id,
        name: model.id,
        machine: machine.name,
        isLocal: machine.isLocal,
        baseUrl: machine.baseUrl,
        loaded: model.loaded,
      }))
    );
    return NextResponse.json({ models, defaultModel: process.env.VLLM_MODEL });
  } catch (error) {
    // Return empty models array if vLLM is not available
    return NextResponse.json({ models: [] }, { status: 200 });
  }
}
