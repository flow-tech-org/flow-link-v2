"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/lib/actions/onboarding";
import { isDuplicateManagementNumberError, parseCustomSkillNames, parseProjectForm } from "@/lib/project-input";
import { prisma } from "@/lib/prisma";
import { PROJECT_DELETION_RELATION_COUNTS, getProjectDeletionBlocker } from "@/lib/project-deletion";
import { requireCompany } from "@/lib/session";

const DEFAULT_CONTRACT_TYPE = "業務委託";
const DUPLICATE_MANAGEMENT_NUMBER_MESSAGE = "この管理番号は自社の別の案件で使われています";

export async function createProject(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { company } = await requireCompany();

  const parsed = parseProjectForm(formData);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "入力内容に誤りがあります" };
  }

  const customSkills = parseCustomSkillNames(parsed.data.customSkills);
  if (customSkills.error) return { error: customSkills.error };

  const skillIds = [...new Set(formData.getAll("skills").map(String).filter(Boolean))];
  const features = formData.getAll("features").map(String).filter(Boolean);
  const { publish, ...data } = parsed.data;
  delete data.customSkills;

  const customSkillIds = await Promise.all(
    customSkills.names.map((name) =>
      prisma.skill.upsert({
        where: { name },
        update: {},
        create: { name, category: "OTHER" },
        select: { id: true },
      }),
    ),
  );
  const projectSkillIds = [...new Set([...skillIds, ...customSkillIds.map((skill) => skill.id)])];

  let project;
  try {
    project = await prisma.project.create({
      data: {
        ...data,
        contractType: data.contractType ?? DEFAULT_CONTRACT_TYPE,
        companyId: company.id,
        status: publish === "open" ? "OPEN" : "DRAFT",
        publishedAt: publish === "open" ? new Date() : null,
        features,
        skills: { create: projectSkillIds.map((skillId) => ({ skillId })) },
      },
    });
  } catch (error) {
    if (isDuplicateManagementNumberError(error)) return { error: DUPLICATE_MANAGEMENT_NUMBER_MESSAGE };
    throw error;
  }

  revalidatePath("/company/projects");
  revalidatePath("/projects");
  redirect(`/company/projects?created=${project.id}`);
}

export async function updateProject(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { company } = await requireCompany();
  const projectId = String(formData.get("projectId") ?? "");

  const existing = await prisma.project.findFirst({
    where: { id: projectId, companyId: company.id },
  });
  if (!existing) return { error: "案件が見つかりません" };

  const parsed = parseProjectForm(formData);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "入力内容に誤りがあります" };
  }

  const customSkills = parseCustomSkillNames(parsed.data.customSkills);
  if (customSkills.error) return { error: customSkills.error };

  const skillIds = [...new Set(formData.getAll("skills").map(String).filter(Boolean))];
  const features = formData.getAll("features").map(String).filter(Boolean);
  const { publish, ...data } = parsed.data;
  delete data.customSkills;

  const becomesOpen = publish === "open";

  try {
    await prisma.$transaction(async (tx) => {
      const customSkillIds = await Promise.all(
        customSkills.names.map((name) =>
          tx.skill.upsert({
            where: { name },
            update: {},
            create: { name, category: "OTHER" },
            select: { id: true },
          }),
        ),
      );
      const projectSkillIds = [...new Set([...skillIds, ...customSkillIds.map((skill) => skill.id)])];

      await tx.projectSkill.deleteMany({ where: { projectId } });
      await tx.project.update({
        where: { id: projectId },
        data: {
          ...data,
          managementNumber: data.managementNumber ?? null,
          contractType: data.contractType ?? DEFAULT_CONTRACT_TYPE,
          status: becomesOpen ? "OPEN" : existing.status === "CLOSED" ? "CLOSED" : "DRAFT",
          publishedAt: becomesOpen ? (existing.publishedAt ?? new Date()) : existing.publishedAt,
          features,
          skills: { create: projectSkillIds.map((skillId) => ({ skillId })) },
        },
      });
    });
  } catch (error) {
    if (isDuplicateManagementNumberError(error)) return { error: DUPLICATE_MANAGEMENT_NUMBER_MESSAGE };
    throw error;
  }

  revalidatePath("/company/projects");
  revalidatePath(`/projects/${projectId}`);
  redirect("/company/projects");
}

export async function updateProjectStatus(formData: FormData) {
  const { company } = await requireCompany();
  const projectId = String(formData.get("projectId") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!["OPEN", "CLOSED"].includes(status)) return;

  const existing = await prisma.project.findFirst({
    where: { id: projectId, companyId: company.id },
  });
  if (!existing) return;

  await prisma.project.update({
    where: { id: projectId },
    data: {
      status: status as "OPEN" | "CLOSED",
      publishedAt: status === "OPEN" ? (existing.publishedAt ?? new Date()) : existing.publishedAt,
    },
  });

  revalidatePath("/company/projects");
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/projects");
}

export async function deleteProjectDraft(formData: FormData) {
  const { company } = await requireCompany();
  const projectId = String(formData.get("projectId") ?? "");

  const existing = await prisma.project.findFirst({
    where: { id: projectId, companyId: company.id },
    select: { id: true, status: true, _count: { select: PROJECT_DELETION_RELATION_COUNTS } },
  });
  if (!existing) redirect("/company/projects");

  const blocker = getProjectDeletionBlocker(existing);
  if (blocker) redirect(`/company/projects?deleteError=${blocker}`);

  // 確認から削除までの間に公開や応募があっても消さないよう、条件をつけて消す
  const { count } = await prisma.project.deleteMany({
    where: {
      id: existing.id,
      companyId: company.id,
      status: "DRAFT",
      applications: { none: {} },
      scouts: { none: {} },
      conversations: { none: {} },
    },
  });
  if (count === 0) {
    redirect("/company/projects?deleteError=changed");
  }

  revalidatePath("/company/projects");
  redirect("/company/projects?deleted=1");
}
