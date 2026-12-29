"use client";

import ReviewListItem from "@/components/feedback/review-list-item";
import {
  fetchCommentContacts,
  fetchComments,
  mergeCommentContacts,
} from "@/components/streetlives-api-service";
import { useMemo } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { useQuery } from "@tanstack/react-query";
import { useAdminUser, useStuffUser } from "@/components/use-user-role";
import { Authenticator } from "@aws-amplify/ui-react";
import { ScrollProvider, useScrollContainer } from "@/context/ScrollContext";

export default function ReviewListWrapper({
  locationId,
  organizationId,
  location_services,
  orgName,
}: {
  locationId: string;
  organizationId: string;
  location_services: string[];
  orgName: string;
}) {
  return (
    <Authenticator.Provider>
      <ScrollProvider>
        <ReviewList
          locationId={locationId}
          organizationId={organizationId}
          location_services={location_services}
          orgName={orgName}
        />
      </ScrollProvider>
    </Authenticator.Provider>
  );
}

export function ReviewList({
  locationId,
  organizationId,
  location_services,
  orgName,
}: {
  locationId: string;
  organizationId: string;
  location_services: string[];
  orgName: string;
}) {
  const { isStuffUser } = useStuffUser(organizationId);
  const { isAdmin } = useAdminUser();
  const containerRef = useScrollContainer();

  const {
    data: comments,
    status,
    error,
  } = useQuery({
    queryKey: ["comments"],
    queryFn: () => fetchComments(locationId),
    select: (data) =>
      data?.filter((comment) => (isAdmin ? true : comment.hidden !== true)),
  });

  // Fetched separately from the public comments, and only for viewers who may
  // see the emails. The API decides who that is; these flags just skip a
  // request that would be refused. gcTime 0 drops the emails from the query
  // cache as soon as nothing on screen uses them.
  const canSeeContacts = isAdmin === true || isStuffUser === true;
  const { data: contacts } = useQuery({
    queryKey: ["comment-contacts", locationId],
    queryFn: () => fetchCommentContacts(locationId),
    enabled: canSeeContacts,
    gcTime: 0,
    retry: false,
  });

  const data = useMemo(
    () =>
      comments &&
      mergeCommentContacts(comments, canSeeContacts ? contacts : undefined),
    [comments, contacts, canSeeContacts],
  );

  return status === "pending" ? (
    <div className="p-4 flex flex-1 flex-col space-y-10 bg-white">
      <CommentSkeleton />
      <CommentSkeleton />
      <CommentSkeleton />
    </div>
  ) : status === "error" ? (
    <p className="p-4 bg-white rounded-md m-4 text-sm text-danger">
      Error: {error.message}
    </p>
  ) : (
    <>
      {data?.length ? (
        <ul
          ref={containerRef}
          className="flex flex-col space-y-2 h-full overflow-y-auto pb-12"
        >
          {data.map((comment) => (
            <ReviewListItem
              key={comment.id}
              comment={comment}
              isStuffUser={isStuffUser}
              isAdmin={isAdmin || false}
              locationServices={location_services}
              orgName={orgName}
            />
          ))}
        </ul>
      ) : (
        <p className="p-4 bg-white rounded-md m-4 text-sm">
          Nothing to show yet
        </p>
      )}
    </>
  );
}

function CommentSkeleton() {
  return (
    <div>
      <div className="flex items-center space-x-4 mb-3">
        <Skeleton className="h-12 w-12 rounded-full" />
        <div className="space-y-2">
          <Skeleton className="h-4 w-[250px]" />
          <Skeleton className="h-4 w-[200px]" />
        </div>
      </div>
      <Skeleton className="h-[100px] w-full rounded-xl" />
    </div>
  );
}
